$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot)
$env:WRANGLER_HIDE_BANNER='true'
$env:NO_COLOR='1'
$cli='.\node_modules\.bin\wrangler.cmd'
if (!(Test-Path $cli)) {throw "Run npm ci first"}
$identity=& $cli whoami
$identity | Out-Host
if (($identity -join "`n") -notmatch 'workers_scripts\s+\(write\)') {
 Write-Host 'Cloudflare Workers Scripts write permission is missing.'
 $choice='LOGIN'
} else {
 $choice=Read-Host "Use the Cloudflare account above? Type YES to deploy, or LOGIN to sign in"
}
if ($choice -ceq 'LOGIN'){
 Write-Host 'Open the verification URL below in your preferred browser and enter the displayed code.'
 & $cli login --device --browser=false --use-keyring --scopes account:read user:read workers:write workers_scripts:write
 if ($LASTEXITCODE) {throw "Login failed"}
} elseif ($choice -cne "YES" -or $LASTEXITCODE) {throw "Login required"}
& $cli deploy | Tee-Object -Variable deployLog | Out-Host
if ($LASTEXITCODE) {throw "Deploy failed"}
$url=[regex]::Match(($deployLog -join ' '),'https://photomap-uploads\.[a-z0-9-]+\.workers\.dev').Value
if (!$url) {throw "Missing workers.dev URL"}
$secret=Read-Host 'Paste fine-grained Contents write token for PhotoMap-Photos only' -AsSecureString
if (!$secret.Length) {throw "Missing token"}
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
 [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) | & $cli secret put PHOTOS_TOKEN
 if ($LASTEXITCODE) {throw "Cloudflare secret upload failed"}
} finally {
 [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
 $secret.Dispose()
}
for($n=0;$n -lt 15;$n++){
 Start-Sleep -Seconds 4
 try{
  if ((Invoke-RestMethod "$url/health").ready){
   Invoke-RestMethod "$url/spots" | Out-Null
   $ready=$true
   break
  }
 } catch {}
}
if (!$ready) {throw "Worker health check failed. Site unchanged."}
$config=ConvertTo-Json -InputObject @{url=$url} -Compress
foreach($file in 'public/uploads.json','docs/uploads.json'){
 [IO.File]::WriteAllText((Join-Path (Get-Location) $file),$config)
}
git add -- public/uploads.json docs/uploads.json
git -c user.email=yangphototw@users.noreply.github.com commit -m "Connect PhotoMap upload service" -- public/uploads.json docs/uploads.json
if ($LASTEXITCODE) {throw "Config commit failed"}
git push origin HEAD:main
if ($LASTEXITCODE) {throw "Config push failed"}

