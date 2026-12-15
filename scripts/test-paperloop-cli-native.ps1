param([Parameter(Mandatory=$true)][string]$Fixture)
$ErrorActionPreference='Stop'
$tests=New-Object 'System.Collections.Generic.List[string]'
$f=[IO.File]::ReadAllText($Fixture) | ConvertFrom-Json
$root=Split-Path -Parent $Fixture
if((Split-Path -Leaf $root) -notmatch '^paperloop-native-test-[a-f0-9-]+$') {throw 'Only disposable native fixtures are allowed'}
$cli=Join-Path $PSScriptRoot '../cli/paperloop.ps1'
$shell=Join-Path $PSHOME 'powershell.exe'
function RunCLI($action,$extra=@()) {
 $args=@('-NoProfile','-ExecutionPolicy','Bypass','-File',$cli,$action,'-ProfilePath',$f.profilePath)
 if($action -notin @('status','targets')) {$args+=@('-LibraryId',[string]$f.libraryID,'-CollectionKey',$f.collectionKey)}
 $text=& $shell @args @extra
 if($LASTEXITCODE -ne 0) {throw "CLI $action failed: $text"}
 return ($text | Out-String | ConvertFrom-Json)
}
function Check($ok,$label) {if(!$ok){throw $label};$tests.Add($label)}
# Windows PowerShell 5.1 adds a BOM with Set-Content -Encoding UTF8.
# Older Gecko IOUtils.readJSON expects the file to start with JSON.
function Write-CLIReport($result) {
 [IO.File]::WriteAllText((Join-Path $root 'cli-report.json'),($result | ConvertTo-Json -Depth 10),[Text.UTF8Encoding]::new($false))
}
try {
 $s=RunCLI status;Check ($s.pluginVersion -eq '0.5.15') 'connect and status'
 $s=RunCLI targets;Check ($s.libraries.Count -gt 0) 'discover targets'
 $s=RunCLI list;Check ($s.rows.Count -eq 2) 'list current scope'
 $keys=$f.keys -join ','
 $s=RunCLI restore @('-ItemKeys',$keys);Check (@($s.rows | Where-Object excluded).Count -eq 0) 'restore multiple items'
 $s=RunCLI move @('-ItemKey',$f.keys[1],'-Position','1');Check ($s.rows[0].itemKey -eq $f.keys[1]) 'move to numbered position'
 $s=RunCLI move @('-ItemKey',$f.keys[1],'-Direction','down');Check ($s.rows[1].itemKey -eq $f.keys[1]) 'move down'
 $s=RunCLI move @('-ItemKey',$f.keys[1],'-Direction','up');Check ($s.rows[0].itemKey -eq $f.keys[1]) 'move up'
 $s=RunCLI gray @('-ItemKeys',$keys);Check (@($s.rows | Where-Object excluded).Count -eq 2) 'gray multiple items'
 Check (@($s.rows | Where-Object {$null -ne $_.number}).Count -eq 0) 'gray items have no number'
 $s=RunCLI restore @('-ItemKeys',$keys);Check (@($s.rows | Where-Object excluded).Count -eq 0) 'restore after gray'
 $s=RunCLI reorder @('-ItemKeys',$keys);Check (($s.rows.itemKey -join ',') -eq $keys) 'explicit full reorder'
 $s=RunCLI gray @('-ItemKeys',$f.keys[0]);Check ($s.rows[-1].excluded) 'gray item moves to excluded area'
 $s=RunCLI undo;Check (@($s.rows | Where-Object excluded).Count -eq 0) 'undo previous CLI change'
 Write-CLIReport @{ok=$true;tests=@($tests)}
} catch {
 Write-CLIReport @{ok=$false;tests=@($tests);error=$_.Exception.Message}
 throw
}
