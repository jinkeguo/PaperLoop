<#
.SYNOPSIS
Queue one article in PaperLoop or inspect its collection job (PowerShell 5.1+).
.EXAMPLE
.\paperloop-agent.ps1 status
.EXAMPLE
.\paperloop-agent.ps1 collect -Url 'https://www.sciencedirect.com/science/article/pii/S0957417424010339' -Quick
.EXAMPLE
.\paperloop-agent.ps1 collect -Url 'https://www.sciencedirect.com/science/article/pii/S0957417424010339' -CollectionKey ABCD1234
.EXAMPLE
.\paperloop-agent.ps1 save-page -Url 'https://www.sciencedirect.com/science/article/pii/S0957417424010339' -Quick
.EXAMPLE
.\paperloop-agent.ps1 job -JobID 0123456789abcdef0123456789abcdef
#>
param(
    [string]$Action,
    [string]$Url,
    [string]$Doi,
    [string]$JobID,
    [string]$RequestID,
    [string]$ProfilePath,
    [string]$WaitSeconds = '0',
    [string]$CollectionKey,
    [switch]$Quick
)
$ErrorActionPreference = 'Stop'
$client = $null
$failure = $null
$exitCode = 0
$elapsed = $null
$trackedJob = $null
$trackedRequest = $null
$pendingStates = @('queued', 'running')
$finalStates = @('saved', 'metadata_only', 'login_required', 'verification_required',
    'access_denied', 'page_changed', 'unrecognized', 'failed', 'uncertain', 'cancelled')

function Stop-PaperLoopAgent([string]$Code, [string]$Description, [int]$HttpStatus = 0) {
    $script:failure = [ordered]@{ok=$false; error=$Code; message=$Description}
    if ($HttpStatus) { $script:failure.httpStatus = $HttpStatus }
    throw 'PaperLoop agent command failed.'
}

function Get-PaperLoopAgentProfile {
    $base = Join-Path $env:APPDATA 'Zotero/Zotero'
    $ini = Join-Path $base 'profiles.ini'
    if (![IO.File]::Exists($ini)) {
        Stop-PaperLoopAgent 'PROFILE_NOT_FOUND' 'No Zotero profiles.ini. Specify -ProfilePath.'
    }
    $profiles = @()
    $section = $null
    foreach ($line in [IO.File]::ReadAllLines($ini)) {
        if ($line -match '^\[(.+)\]$') {
            $section = @{Section=$Matches[1]}
            $profiles += ,$section
        } elseif ($section -and $line -match '^([^=]+)=(.*)$') {
            $section[$Matches[1]] = $Matches[2]
        }
    }
    $candidates = @($profiles | Where-Object { $_.Section -like 'Profile*' -and $_.Path })
    $defaults = @($candidates | Where-Object { $_.Default -eq '1' })
    if ($defaults.Count -eq 1) { $selected = $defaults[0] }
    elseif ($candidates.Count -eq 1) { $selected = $candidates[0] }
    else { Stop-PaperLoopAgent 'PROFILE_REQUIRED' 'Specify the active Zotero configuration directory with -ProfilePath.' }
    if ($selected.IsRelative -eq '1') { return (Join-Path $base $selected.Path) }
    return $selected.Path
}

function Invoke-PaperLoopAgent([hashtable]$Payload, [int]$PollTimeoutMs = 0) {
    $json = $Payload | ConvertTo-Json -Depth 6 -Compress
    $content = [Net.Http.StringContent]::new($json, [Text.Encoding]::UTF8, 'application/json')
    $response = $null
    $cancel = [Threading.CancellationTokenSource]::new()
    if ($PollTimeoutMs -gt 0) { $cancel.CancelAfter($PollTimeoutMs) }
    try {
        try {
            $response = $client.PostAsync($endpoint, $content, $cancel.Token).GetAwaiter().GetResult()
            $text = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
        } catch {
            if ($PollTimeoutMs -gt 0 -and $cancel.IsCancellationRequested) { return $null }
            Stop-PaperLoopAgent 'ZOTERO_UNREACHABLE' 'Check Zotero and the local profile. No write was retried. Check an existing job before submitting again.'
        }
        $status = [int]$response.StatusCode
        $invalid = 'Expected a PaperLoop JSON response. Check the plugin version and restart Zotero.'
        if ($text -notmatch '^\s*\{' -or $text.Length -gt 1048576) {
            Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status
        }
        try { $reply = $text | ConvertFrom-Json } catch { Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status }
        # Never forward an echoed local credential, raw HTML, or a server exception to the caller.
        $canonical = $reply | ConvertTo-Json -Depth 16 -Compress
        if ($canonical.IndexOf($connection.token, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or
            $canonical -match '"(token|cookie|authorization|password|html|headers|stack)"\s*:') {
            Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status
        }
        if (!$response.IsSuccessStatusCode -or $reply.ok -ne $true) {
            $code = 'REQUEST_REJECTED'
            if ($reply.error -is [string] -and $reply.error -cmatch '^[A-Za-z][A-Za-z0-9_-]{0,79}$') { $code = $reply.error }
            $message = 'PaperLoop rejected this command. Check status and the job before trying again.'
            if ($reply.message -is [string] -and $reply.message.Length -le 400 -and $reply.message -notmatch '[<>\r\n]') {
                $message = $reply.message
            }
            if ($Action -eq 'save-page' -and $code -in @('INVALID_FIELDS','UNKNOWN_ACTION')) {
                $message = 'Update both PaperLoop plugins to use save-page. No fallback to collect was attempted.'
            }
            Stop-PaperLoopAgent $code $message $status
        }
        if ($reply.ok -isnot [bool] -or $canonical -match '<[!/?A-Za-z]') {
            Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status
        }
        if ($Payload.action -eq 'agent-status') {
            if ($reply.enabled -isnot [bool] -or $reply.connected -isnot [bool]) {
                Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status
            }
        } elseif ($reply.jobID -isnot [string] -or $reply.jobID -cnotmatch '^[a-fA-F0-9]{32}$' -or
            ($Payload.jobID -and $Payload.jobID -ne $reply.jobID) -or
            ($CollectionKey -and $reply.collectionKey -cne $CollectionKey) -or
            ($Action -eq 'save-page' -and ($reply.collectionKey -cnotmatch '^[A-Z0-9]{8}\z' -or
                $reply.openPageOnly -isnot [bool] -or (!$reply.openPageOnly -and $reply.state -cne 'saved'))) -or
            $reply.state -isnot [string] -or $reply.state -cnotin ($pendingStates + $finalStates)) {
            Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status
        }
        if ($Payload.action -ne 'agent-status') {
            if ($null -ne $reply.blockedBy -or $null -ne $reply.blockedReason) {
                if ($reply.state -cne 'queued' -or $reply.blockedBy -isnot [string] -or
                    $reply.blockedBy -cnotmatch '^[a-fA-F0-9]{32}\z' -or $reply.blockedBy -eq $reply.jobID -or
                    $reply.blockedReason -isnot [string] -or $reply.blockedReason -cnotin @('verification_required','login_required')) {
                    Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status
                }
            }
            if (($null -ne $reply.retried -and $reply.retried -isnot [bool]) -or
                ($null -ne $reply.hasPDF -and $reply.hasPDF -isnot [bool]) -or
                ($null -ne $reply.hasSnapshot -and $reply.hasSnapshot -isnot [bool])) {
                Stop-PaperLoopAgent 'INVALID_RESPONSE' $invalid $status
            }
        }
        return $reply
    } finally {
        if ($response) { $response.Dispose() }
        $cancel.Dispose()
        $content.Dispose()
    }
}

function Get-PaperLoopNextAction($Job) {
    if ($Job.blockedBy) { return 'handle_blocker' }
    if ($Job.state -in $pendingStates) { return 'check_job' }
    if ($Job.retried -eq $true -and $Job.state -in @('unrecognized','failed','page_changed')) { return 'ask_user' }
    if ($Job.state -eq 'saved' -and $Job.hasPDF -eq $true) { return 'done' }
    switch ($Job.state) {
        'verification_required' { return 'verify_in_browser' }
        'login_required' { return 'sign_in' }
        'access_denied' { return 'check_access' }
        'uncertain' { return 'check_library' }
        'cancelled' { return 'stopped' }
        'failed' { return 'inspect_error' }
        { $_ -in @('metadata_only','saved') } { return 'check_pdf' }
        default { return 'check_article' }
    }
}

try {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $commands = @{status='agent-status'; collect='collect'; 'save-page'='collect'; job='collection-job'; resume='collection-resume'; cancel='collection-cancel'}
    if ($args.Count -or !$commands.ContainsKey($Action)) {
        Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Use status, collect, save-page, job, resume, or cancel. The destination is authorized in Zotero.'
    }
    if ($WaitSeconds -notmatch '^[0-9]{1,3}$' -or [int]$WaitSeconds -gt 300 -or
        ($PSBoundParameters.ContainsKey('WaitSeconds') -and $Action -notin @('collect','save-page','resume','job'))) {
        Stop-PaperLoopAgent 'INVALID_ARGUMENT' '-WaitSeconds accepts 0 to 300 with collect, save-page, resume, or job.'
    }
    if ($Quick) {
        if ($PSBoundParameters.ContainsKey('WaitSeconds') -or $Action -notin @('collect','save-page','resume','job')) {
            Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Use -Quick instead of -WaitSeconds with collect, save-page, resume, or job.'
        }
        $WaitSeconds = '8'
    }
    $payload = @{action=$commands[$Action]}
    if ($Action -eq 'save-page') { $payload.openPageOnly = $true }
    if ($PSBoundParameters.ContainsKey('CollectionKey')) {
        if ($payload.action -ne 'collect' -or $CollectionKey -cnotmatch '^[A-Za-z0-9]{8}\z') {
            Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Only collect and save-page accept -CollectionKey. Choose an 8-character alphanumeric key from status.collections.'
        }
        $CollectionKey = $CollectionKey.ToUpperInvariant()
        $payload.collectionKey = $CollectionKey
    }
    if ($payload.action -eq 'collect') {
        $article = $null
        if (![Uri]::TryCreate($Url, [UriKind]::Absolute, [ref]$article) -or
            $article.Scheme -ne 'https' -or $article.UserInfo -or !$article.IsDefaultPort -or $Url -match '[\x00-\x20]') {
            Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Use -Url with an HTTPS article URL and no embedded credentials.'
        }
        $payload.url = $Url
        if ($Doi) { $payload.doi = $Doi }
    } elseif ($Url -or $Doi) {
        Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Only collect and save-page accept -Url and -Doi.'
    }
    if ($Action -in @('job','resume','cancel')) {
        if ($JobID -cnotmatch '^[a-fA-F0-9]{32}$') {
            Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Specify a 32-character hexadecimal -JobID.'
        }
        $trackedJob = $JobID.ToLowerInvariant()
        $payload.jobID = $trackedJob
    } elseif ($JobID) {
        Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Use -JobID with job, resume, or cancel.'
    }
    if ($Action -in @('collect','save-page','resume','cancel')) {
        if (!$RequestID) { $RequestID = [guid]::NewGuid().ToString('N') }
        if ($RequestID -cnotmatch '^[a-zA-Z0-9-]{16,80}$') {
            Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Use 16 to 80 letters, digits or hyphens for -RequestID.'
        }
        $trackedRequest = $RequestID
        $payload.requestID = $RequestID
    } elseif ($RequestID) {
        Stop-PaperLoopAgent 'INVALID_ARGUMENT' 'Only collect, save-page, resume, and cancel accept -RequestID.'
    }

    if (!$ProfilePath) { $ProfilePath = Get-PaperLoopAgentProfile }
    $discovery = Join-Path $ProfilePath 'paperloop-cli.json'
    if (![IO.File]::Exists($discovery)) {
        Stop-PaperLoopAgent 'CONNECTION_NOT_FOUND' 'Install the Agent-enabled PaperLoop plugin, restart Zotero, and check -ProfilePath.'
    }
    $connection = $null
    try { $connection = [IO.File]::ReadAllText($discovery) | ConvertFrom-Json } catch {}
    if ($null -eq $connection -or $connection -is [array] -or $connection.protocol -ne 1 -or
        $connection.host -cne '127.0.0.1' -or $connection.path -cne '/paperloop/cli/v1' -or
        $connection.port -notmatch '^[0-9]{1,5}$' -or [int]$connection.port -lt 1 -or [int]$connection.port -gt 65535 -or
        $connection.token -isnot [string] -or $connection.token -cnotmatch '^[a-f0-9]{64}$') {
        Stop-PaperLoopAgent 'INVALID_CONNECTION' 'The local PaperLoop connection file is invalid. Restart Zotero.'
    }
    $endpoint = 'http://127.0.0.1:' + [int]$connection.port + '/paperloop/cli/v1'
    Add-Type -AssemblyName System.Net.Http
    $handler = [Net.Http.HttpClientHandler]::new()
    $handler.UseProxy = $false
    $handler.AllowAutoRedirect = $false
    $client = [Net.Http.HttpClient]::new($handler)
    $client.Timeout = [TimeSpan]::FromSeconds(15)
    $client.MaxResponseContentBufferSize = 1048576
    $client.DefaultRequestHeaders.Add('X-PaperLoop-CLI-Token', $connection.token)
    $client.DefaultRequestHeaders.Add('Zotero-Allowed-Request', '1')

    # Quick shares one local time budget between submission and read-only checks.
    # An unacknowledged write must never be automatically resubmitted.
    $elapsed = [Diagnostics.Stopwatch]::StartNew()
    if ($Quick) {
        $result = Invoke-PaperLoopAgent $payload ([int]$WaitSeconds * 1000)
        if ($null -eq $result) {
            Stop-PaperLoopAgent 'REQUEST_TIMEOUT' 'No reply within the quick budget. Check the job before retrying. Delivery is unknown.'
        }
    } else { $result = Invoke-PaperLoopAgent $payload }
    if ($Action -ne 'status') {
        $trackedJob = $result.jobID
        if ($Action -eq 'save-page') { $CollectionKey = $result.collectionKey }
        $budget = [int]$WaitSeconds * 1000
        $clock = if ($Quick) { $elapsed } else { [Diagnostics.Stopwatch]::StartNew() }
        while ($budget -gt 0 -and $result.state -in $pendingStates -and !$result.blockedBy) {
            $remaining = $budget - $clock.ElapsedMilliseconds
            if ($remaining -le 0) { break }
            Start-Sleep -Milliseconds ([Math]::Min([long]750, $remaining))
            $remaining = $budget - $clock.ElapsedMilliseconds
            if ($remaining -le 0) { break }
            $updated = Invoke-PaperLoopAgent @{action='collection-job';jobID=$trackedJob} $remaining
            if ($null -eq $updated) { break }
            $result = $updated
        }
        if ($budget -gt 0 -and $result.state -in $pendingStates -and !$result.blockedBy) {
            $result | Add-Member -NotePropertyName waitTimedOut -NotePropertyValue $true -Force
        }
        if ($trackedRequest) { $result | Add-Member -NotePropertyName requestID -NotePropertyValue $trackedRequest -Force }
        $result | Add-Member -NotePropertyName elapsedMs -NotePropertyValue $elapsed.ElapsedMilliseconds -Force
        $result | Add-Member -NotePropertyName nextAction -NotePropertyValue (Get-PaperLoopNextAction $result) -Force
        if ($result.blockedBy -or $result.state -in @('login_required','verification_required','access_denied','page_changed','unrecognized','failed','uncertain') -or
            ($result.state -eq 'cancelled' -and $Action -ne 'cancel')) { $exitCode = 2 }
    }
} catch {
    if (!$failure) { $failure = [ordered]@{ok=$false; error='CLIENT_ERROR'; message='Cannot complete this command. Check the profile, plugin version, and parameters.'} }
    if ($trackedRequest) { $failure.requestID = $trackedRequest }
    if ($trackedJob) { $failure.jobID = $trackedJob }
    if ($elapsed) { $failure.elapsedMs = $elapsed.ElapsedMilliseconds }
    $result = $failure
    $exitCode = 1
} finally {
    if ($client) { $client.Dispose() }
}
$result | ConvertTo-Json -Depth 16 -Compress
exit $exitCode
