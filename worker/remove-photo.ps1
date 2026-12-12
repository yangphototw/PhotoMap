param([Parameter(Mandatory)][guid]$Id)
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
if ((Read-Host "Remove from the public gallery and latest Git revision? Type DELETE") -cne 'DELETE') {return}
$next=@($list | Where-Object id -ne $Id.ToString())
$ids=if ($row.photos) { $row.photos | ForEach-Object { [guid]$_.id } } else { $Id }
$changes=@(foreach ($photo in $ids) {
 ${path="photos/$photo.jpg";type="blob";mode="100644";sha=$null}
})
$changes+=${path="index.json";type="blob";mode="100644";content=(ConvertTo-Json -InputObject $next -Depth 8 -Compress)}
$tree=Invoke-PhotoRepository "git/trees" ${base_tree=$head.commit.tree.sha;tree=$changes}
$commit=Invoke-PhotoRepository "git/commits" @{message="Remove photo $Id";tree=$tree.sha;parents=@($head.sha)}
Invoke-PhotoRepository "git/refs/heads/main" @{sha=$commit.sha;force=$false} "PATCH" | Select-Object ref

