param([string]$ZoteroPath = 'C:/Program Files/Zotero/zotero.exe', [string]$Package = '', [ValidateRange(1,600)][int]$ReportTimeoutSeconds=180, [switch]$AgentE2E, [switch]$AgentLive, [switch]$AgentReconnect, [string]$CNKITranslatorDirectory='')
$ErrorActionPreference = 'Stop'
if(($AgentLive -and $AgentE2E) -or ($AgentReconnect -and ($AgentLive -or $AgentE2E))){throw 'Choose either controlled or live publisher tests'}
$useBrowser=$AgentE2E -or $AgentLive -or $AgentReconnect
Add-Type -AssemblyName System.IO.Compression.FileSystem
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$nativeVersion=(Get-Content -LiteralPath (Join-Path $repo 'zotero-plugin/manifest.json') -Raw | ConvertFrom-Json).version
if(!$Package){$Package="paperloop-release/PaperLoop-for-Zotero-$nativeVersion.xpi"}
$packagePath=[IO.Path]::GetFullPath((Join-Path $repo $Package))
$packageSHA256=(Get-FileHash -LiteralPath $packagePath -Algorithm SHA256).Hash
$root = Join-Path $repo ('paperloop-release/paperloop-native-test-'+[guid]::NewGuid().ToString())
if($useBrowser){
    $browserVersion=(Get-Content -LiteralPath (Join-Path $repo 'browser-extension/manifest.json') -Raw | ConvertFrom-Json).version
    $browserZip=Join-Path (Split-Path $packagePath -Parent) "PaperLoop-Browser-Extension-$browserVersion.zip"
    [IO.Compression.ZipFile]::ExtractToDirectory($browserZip,(Join-Path $root 'browser-extension'))
    Write-Output ('Isolated Edge extension SHA256: '+(Get-FileHash -LiteralPath $browserZip).Hash)
}
$profile = Join-Path $root 'profile'
$data = Join-Path $root 'data'
$extensions = Join-Path $profile 'extensions'
$taskTempPath = Join-Path $root 'tmp'
New-Item -ItemType Directory -Path $extensions,$data,$taskTempPath -Force | Out-Null
if($CNKITranslatorDirectory){
    # The optional test input is a pair of upstream files, never a user profile.
    if(!$AgentE2E){throw 'Use -CNKITranslatorDirectory with -AgentE2E'}
    $translatorDir=Join-Path $data 'translators'
    New-Item -ItemType Directory -Path $translatorDir -Force | Out-Null
    $expectedFiles=@{
        'CNKI.js'='12531C118225B7E8F3FCD6019425F89CB3896381D60FE63598C88C1B605F0180'
        'CNKI Refer.js'='32AF8AFFE5D62403DCEAC2061EC4767AD23D612C438AB0E82BE96EB9C6377561'
    }
    foreach($file in $expectedFiles.Keys){
        $src=Join-Path $CNKITranslatorDirectory $file
        if((Get-FileHash -LiteralPath $src).Hash -ne $expectedFiles[$file]){throw "Unexpected test translator: $file"}
        Copy-Item -LiteralPath $src -Destination (Join-Path $translatorDir $file)
    }
}
$listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$listener.Start();$testPort=$listener.LocalEndpoint.Port;$listener.Stop()
$prefs = @(
    ('user_pref("extensions.zotero.httpServer.port", '+$testPort+');'),
    ('user_pref("extensions.zotero.paperloop.test.cliScript", '+(ConvertTo-Json (Join-Path $repo 'scripts/test-paperloop-cli-native.ps1') -Compress)+');'),
    'user_pref("extensions.zotero.httpServer.enabled", true);',
    ('user_pref("extensions.zotero.paperloop.test.agentE2E", '+($useBrowser.ToString().ToLowerInvariant())+');'),
    ('user_pref("extensions.zotero.paperloop.test.agentLive", '+($AgentLive.ToString().ToLowerInvariant())+');'),
    ('user_pref("extensions.zotero.paperloop.test.agentReconnect", '+($AgentReconnect.ToString().ToLowerInvariant())+');'),
    'user_pref("extensions.zotero.downloadAssociatedFiles", true);',
    'user_pref("extensions.zotero.automaticScraperUpdates", false);',
    'user_pref("app.update.auto", false);',
    'user_pref("extensions.zotero.dataDir", '+(ConvertTo-Json $data -Compress)+');',
    'user_pref("extensions.zotero.useDataDir", true);',
    'user_pref("extensions.zotero.firstRun", false);',
    'user_pref("extensions.zotero.firstRun2", false);',
    'user_pref("extensions.zotero.firstRun.skipFirefoxProfileAccessCheck", true);',
    'user_pref("extensions.zotero.sync.autoSync", false);',
    'user_pref("extensions.zoteroWinWordIntegration.skipInstallation", true);',
    'user_pref("extensions.zoteroOpenOfficeIntegration.skipInstallation", true);',
    'user_pref("extensions.autoDisableScopes", 0);',
    'user_pref("extensions.enabledScopes", 15);'
)
$prefs | Set-Content -LiteralPath (Join-Path $profile 'user.js') -Encoding utf8
Copy-Item -LiteralPath $packagePath -Destination (Join-Path $extensions 'paperloop-doi-bridge@paperloop.app.xpi')
@{package=$packagePath;packageSHA256=$packageSHA256;zotero=$ZoteroPath;profile=$profile;port=$testPort} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'launch.json') -Encoding utf8
$stream=[IO.File]::Open((Join-Path $extensions 'paperloop-release-test@local.invalid.xpi'),[IO.FileMode]::CreateNew)
$zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
try {
    foreach($file in Get-ChildItem -LiteralPath (Join-Path $repo 'test/paperloop-native') -File){[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,$file.Name) | Out-Null}
    foreach($name in @('paperLoopFlow_inject.js','paperLoopSync_inject.js')){[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $repo "browser-extension/inject/$name"),$name) | Out-Null}
} finally {$zip.Dispose();$stream.Dispose()}
$rounds=if($AgentReconnect){2}else{1}
foreach($round in 1..$rounds){
$reportFile=if($AgentReconnect -and $round -eq 1){'reconnect-first.json'}else{'report.json'}
$readyFile=if($AgentReconnect -and $round -eq 1){'reconnect-ready.json'}else{'agent-ready.json'}
# Each host extracts bundled styles/translators into TEMP/Zotero at first run.
# Sharing it between isolated hosts can delete another host's in-flight files.
$process=Start-Process -FilePath $ZoteroPath -ArgumentList @('-no-remote','-profile',('"'+$profile+'"')) -Environment @{TEMP=$taskTempPath;TMP=$taskTempPath} -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'stdout.log') -RedirectStandardError (Join-Path $root 'stderr.log')
Write-Output "Isolated test root: $root; PID: $($process.Id); HTTP port: $testPort; XPI SHA256: $packageSHA256"
try {
    if ($useBrowser) {
        $readyPath=Join-Path $root $readyFile
        $watch=[Diagnostics.Stopwatch]::StartNew()
        while (!(Test-Path -LiteralPath $readyPath) -and !(Test-Path -LiteralPath (Join-Path $root $reportFile)) -and $watch.Elapsed.TotalSeconds -lt 100) {Start-Sleep -Milliseconds 300}
        if (Test-Path -LiteralPath $readyPath) {
            $driver=if($AgentLive -or $AgentReconnect){'scripts/test-paperloop-agent-live.cjs'}else{'scripts/test-paperloop-agent-e2e.cjs'}
            & node (Join-Path $repo $driver) $root
            if ($LASTEXITCODE -ne 0 -and !(Test-Path -LiteralPath (Join-Path $root 'agent-e2e.json'))) {throw 'Agent test driver failed to write a result'}
        }
    }
    $result=& (Join-Path $PSScriptRoot 'wait-paperloop-native-report.ps1') -ReportPath (Join-Path $root $reportFile) -ExpectedPackageSHA256 $packageSHA256 -TimeoutSeconds $ReportTimeoutSeconds
    $result | ConvertTo-Json -Depth 8
    if($round -lt $rounds -and !$process.WaitForExit(40000)){throw 'Isolated Zotero did not close for restart'}
}catch {
    # Firefox may restart with another PID. Only stop the process explicitly
    # launched with this disposable profile, never a personal Zotero instance.
    try{Get-CimInstance Win32_Process -Filter "Name='zotero.exe'" | Where-Object {$_.CommandLine -and $_.CommandLine.Contains($profile)} | ForEach-Object {Stop-Process -Id $_.ProcessId -ErrorAction Stop}}catch{Write-Warning 'Could not stop timed-out isolated test instance'}
    throw
}

}
