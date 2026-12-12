<#
.SYNOPSIS
Control PaperLoop ordering in a running Zotero instance (PowerShell 5.1+).
.EXAMPLE
.\paperloop.ps1 targets
.EXAMPLE
.\paperloop.ps1 move -LibraryId 1 -CollectionKey ABCD1234 -ItemKey EFGH5678 -Position 1
#>
[CmdletBinding()]
param(
 [Parameter(Position=0,Mandatory=$true)][ValidateSet('status','targets','list','move','reorder','gray','restore','undo')][string]$Action,
 [string]$ProfilePath,
 [int]$LibraryId,
 [string]$CollectionKey,
 [string]$ItemKey,
 [string[]]$ItemKeys,
 [ValidateSet('up','down')][string]$Direction,
 [Nullable[int]]$Position,
 [string]$Revision,
 [switch]$Table
)
$ErrorActionPreference='Stop'
$client=$null
try {
 if (!$ProfilePath) {
  $base=Join-Path $env:APPDATA 'Zotero/Zotero'
  $ini=Join-Path $base 'profiles.ini'
  if (!(Test-Path -LiteralPath $ini)) {throw 'Zotero profiles.ini not found. Specify -ProfilePath.'}
  $profiles=@();$section=$null
  foreach($line in [IO.File]::ReadAllLines($ini)) {
   if($line -match '^\[(.+)\]$') {$section=@{Section=$Matches[1]};$profiles+=,$section}
   elseif($section -and $line -match '^([^=]+)=(.*)$') {$section[$Matches[1]]=$Matches[2]}
  }
  $candidates=@($profiles | Where-Object {$_.Section -like 'Profile*' -and $_.Path})
  $defaults=@($candidates | Where-Object {$_.Default -eq '1'})
  if($defaults.Count -eq 1) {$selected=$defaults[0]}
  elseif($candidates.Count -eq 1) {$selected=$candidates[0]}
  else {throw 'Multiple Zotero profiles. Specify -ProfilePath explicitly.'}
  if($selected.IsRelative -eq '1') {$ProfilePath=Join-Path $base $selected.Path} else {$ProfilePath=$selected.Path}
 }
 $discoveryPath=Join-Path $ProfilePath 'paperloop-cli.json'
 if(!(Test-Path -LiteralPath $discoveryPath)) {throw 'CLI not available. Install PaperLoop 0.5.10 or newer and restart Zotero, or check -ProfilePath.'}
 $connection=[IO.File]::ReadAllText($discoveryPath) | ConvertFrom-Json
 if($connection.protocol -ne 1 -or $connection.host -cne '127.0.0.1' -or $connection.path -cne '/paperloop/cli/v1' -or $connection.port -notmatch '^\d+$' -or [int]$connection.port -lt 1 -or [int]$connection.port -gt 65535 -or $connection.token -cnotmatch '^[a-f0-9]{64}$') {throw 'Invalid local CLI discovery file.'}
 Add-Type -AssemblyName System.Net.Http
 $handler=New-Object Net.Http.HttpClientHandler
 $handler.UseProxy=$false;$handler.AllowAutoRedirect=$false
 $client=New-Object Net.Http.HttpClient($handler)
 $client.Timeout=[TimeSpan]::FromSeconds(15)
 $client.DefaultRequestHeaders.Add('X-PaperLoop-CLI-Token',[string]$connection.token)
 $client.DefaultRequestHeaders.Add('Zotero-Allowed-Request','1')
 $url='http://127.0.0.1:'+$connection.port+$connection.path
 function Invoke-PaperLoop($body) {
  $content=New-Object Net.Http.StringContent(($body | ConvertTo-Json -Depth 30 -Compress),[Text.Encoding]::UTF8,'application/json')
  $response=$null
  try {
   try {$response=$client.PostAsync($url,$content).GetAwaiter().GetResult()}
   catch {throw 'Cannot reach Zotero or request timed out. Keep Zotero open and check the profile. No automatic retry was made; run list to check whether a write succeeded.'}
   $text=$response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
   try {$result=$text | ConvertFrom-Json} catch {throw ('Unexpected Zotero response: HTTP '+[int]$response.StatusCode)}
   if(!$response.IsSuccessStatusCode -or !$result.ok) {throw ('HTTP '+[int]$response.StatusCode+' '+$result.error+': '+$result.message)}
   return $result
  } finally {if($response){$response.Dispose()};$content.Dispose()}
 }
 $body=@{action=$Action}
 if($Action -notin @('status','targets')) {
  if($LibraryId -lt 1 -or ($CollectionKey -cnotmatch '^[A-Z0-9]{8}$' -and $CollectionKey -cne 'library')) {throw 'Specify -LibraryId and -CollectionKey (8-character key, or library for the entire library). Use targets to discover them.'}
  $body.libraryID=$LibraryId;$body.collectionKey=$CollectionKey
 }
 if($Action -eq 'move') {
  if($ItemKey -cnotmatch '^[A-Z0-9]{8}$') {throw 'move requires -ItemKey from list.'}
  if([bool]$Direction -eq ($null -ne $Position)) {throw 'move requires exactly one of -Direction up/down or -Position N.'}
  $body.itemKey=$ItemKey
  if($Direction) {$body.direction=$Direction} else {$body.position=$Position}
 }
 if($Action -in @('gray','restore','reorder')) {
  $keys=@($ItemKeys | ForEach-Object {$_ -split ','} | ForEach-Object {$_.Trim()})
  if(!$keys.Count -or @($keys | Where-Object {$_ -cnotmatch '^[A-Z0-9]{8}$'}).Count) {throw 'Specify -ItemKeys KEY00001,KEY00002 using keys from list.'}
  $body.itemKeys=$keys
 }
 if($Action -notin @('status','targets','list')) {
  if(!$Revision) {$snapshot=Invoke-PaperLoop @{action='list';libraryID=$LibraryId;collectionKey=$CollectionKey};$Revision=$snapshot.revision}
  $body.revision=$Revision;$body.requestID=[guid]::NewGuid().ToString()
 }
 $result=Invoke-PaperLoop $body
 if($Table -and $null -ne $result.rows) {$result.rows | Format-Table number,itemKey,excluded,title -AutoSize | Out-String -Width 180}
 else {$result | ConvertTo-Json -Depth 30}
} catch {
 [Console]::Error.WriteLine($_.Exception.Message)
 exit 1
} finally {if($client){$client.Dispose()}}
