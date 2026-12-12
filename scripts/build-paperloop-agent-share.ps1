param([string]$PackageDirectory='paperloop-release')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$packages=[IO.Path]::GetFullPath((Join-Path $repo $PackageDirectory))
if(!$packages.StartsWith($repo+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Packages must stay within the repository'}
& (Join-Path $PSScriptRoot 'audit-paperloop-release.ps1') -PackageDirectory $PackageDirectory
$browserVersion=(Get-Content -LiteralPath (Join-Path $repo 'browser-extension/manifest.json') -Raw | ConvertFrom-Json).version
$nativeVersion=(Get-Content -LiteralPath (Join-Path $repo 'zotero-plugin/manifest.json') -Raw | ConvertFrom-Json).version
$name="PaperLoop-$nativeVersion-Agent"
$folder=Join-Path $packages $name
$zipPath=$folder+'.zip'
if ((Test-Path -LiteralPath $folder) -or (Test-Path -LiteralPath $zipPath)) {throw 'Output already exists'}
$null=New-Item -ItemType Directory -Path (Join-Path $folder 'docs')
[IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $packages "PaperLoop-Browser-Extension-$browserVersion.zip"),(Join-Path $folder 'browser-extension'))
Copy-Item -LiteralPath (Join-Path $packages "PaperLoop-for-Zotero-$nativeVersion.xpi") -Destination $folder
foreach($entry in @('COPYING','NOTICE.md','cli/Agent-使用说明.txt','cli/给Agent的操作说明.txt','cli/paperloop-agent.ps1','cli/paperloop.ps1')){
    Copy-Item -LiteralPath (Join-Path $repo $entry) -Destination $folder
}
Copy-Item -LiteralPath (Join-Path $repo 'cli/使用说明.txt') -Destination (Join-Path $folder '排序命令行-使用说明.txt')
foreach ($entry in @('docs/CREDITS.md','docs/PRIVACY.md')) {
    Copy-Item -LiteralPath (Join-Path $repo $entry) -Destination (Join-Path $folder 'docs')
}
[IO.Compression.ZipFile]::CreateFromDirectory($folder,$zipPath,[IO.Compression.CompressionLevel]::Optimal,$true)
$zip=[IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    $files=@(Get-ChildItem -LiteralPath $folder -File -Recurse)
    if($zip.Entries.Count -ne $files.Count){throw 'File count mismatch'}
    foreach($file in $files){
        $relative=[IO.Path]::GetRelativePath($folder,$file.FullName).Replace('\','/')
        if($relative -match '(^|/)(profile|node_modules|_metadata|tests?|\.git)/|\.log$|\.test\.|\.key$|paperloop-cli\.json|agent-ready\.json'){throw "Unexpected file $relative"}
        $entry=$zip.GetEntry("$name/$relative")
        if(!$entry){throw "Missing $relative"}
        $stream=$entry.Open()
        try{$digest=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream))}finally{$stream.Dispose()}
        if ($digest -ne (Get-FileHash -LiteralPath $file.FullName).Hash){throw "Content mismatch $relative"}
    }
    [PSCustomObject]@{File=$zipPath;VerifiedFiles=$files.Count;SHA256=(Get-FileHash -LiteralPath $zipPath).Hash} | ConvertTo-Json -Compress
}finally{$zip.Dispose()}
