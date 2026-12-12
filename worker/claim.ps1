param([Parameter(Mandatory)][guid]$Id,[Parameter(Mandatory)][ValidatePattern("^[0-9a-f]{64}$")][string]$Hash)
$ErrorActionPreference = "Stop"
$repo = "https://api.github.com/repos/yangphototw/PhotoMap-Photos"
$cred = "protocol=https`nhost=github.com`nusername=yangphototw`n`n" | git credential fill
$token = ($cred | Where-Object {$_ -like "password=*"}) -replace "^password=",""
if (!$token) {throw "GitHub sign-in required"}
function Invoke-PhotoRepository($Path, $Body, $Method="POST"){
 $options=@{Uri="$repo/$Path";Headers=@{Authorization="Bearer $token"}}
 if ($Body) {
  $options.Method=$Method
  $options.ContentType="application/json; charset=utf-8"
  $options.Body=[Text.Encoding]::UTF8.GetBytes(($Body | ConvertTo-Json -Depth 10 -Compress))
 }
 Invoke-RestMethod @options
}
$head=Invoke-PhotoRepository "commits/main"
$file=Invoke-PhotoRepository "contents/index.json?ref=$($head.sha)"
$list=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($file.content)) | ConvertFrom-Json
$row=$list | Where-Object id -eq $Id.ToString()
if (!$row) {throw "Unknown photo"}
$row | Select-Object id,title,author | Format-List

if ($row.editHash) {throw "This post already has an editor. Access unchanged."}
Write-Host "Browser fingerprint: $Hash"
if ((Read-Host "Verify the post and fingerprint. Type CLAIM to authorize this browser") -cne 'CLAIM') {return}
$row | Add-Member -NotePropertyName editHash -NotePropertyValue $Hash.ToLowerInvariant()
$json=ConvertTo-Json -InputObject @($list) -Depth 10 -Compress
$encoded=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
Invoke-PhotoRepository "contents/index.json" ${message="Authorize legacy post editor for $Id";sha=$file.sha;content=$encoded} "PUT" | Out-Null
Write-Host "Authorized. Refresh the site in 30 seconds."
