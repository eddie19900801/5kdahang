param(
  [string]$Server = "156.224.147.194",
  [int]$Port = 11870,
  [string]$Key = "C:\Users\Administrator\.ssh\agenttool_226_130_ed25519_20260708_163110"
)

$ErrorActionPreference = "Stop"
$project = Split-Path -Parent $PSScriptRoot
$release = Get-Date -Format "yyyyMMdd-HHmmss"
$remoteRelease = "/www/wwwroot/ikumep-releases/$release"
$previousWeb = ""
$previousAdmin = ""

Push-Location $project
try {
  npm run type-check
  if ($LASTEXITCODE -ne 0) { throw "TypeScript check failed" }
  npm run build:web
  if ($LASTEXITCODE -ne 0) { throw "Web build failed" }
  npm run build:admin
  if ($LASTEXITCODE -ne 0) { throw "Admin build failed" }

  $webIndex = Get-Content -Raw "$project\dist\web\index.html"
  $adminIndex = Get-Content -Raw "$project\dist\admin\index.html"
  if ($webIndex -notmatch 'src="/assets/index-[^"]+\.js"' -or $webIndex -match '/dhang/assets/') {
    throw "Web artifact path check failed"
  }
  if ($adminIndex -notmatch 'src="/dhang/assets/index-[^"]+\.js"') {
    throw "Admin artifact path check failed"
  }

  $previousWeb = (ssh -p $Port -i $Key "root@$Server" "readlink -f /www/wwwroot/ikumep.cn-current-web 2>/dev/null || true" | Select-Object -Last 1)
  $previousAdmin = (ssh -p $Port -i $Key "root@$Server" "readlink -f /www/wwwroot/ikumep.cn-current-admin 2>/dev/null || true" | Select-Object -Last 1)
  ssh -p $Port -i $Key "root@$Server" "mkdir -p '$remoteRelease/web' '$remoteRelease/admin'"
  if ($LASTEXITCODE -ne 0) { throw "Could not create release directory" }
  scp -r -P $Port -i $Key "$project\dist\web\*" "root@${Server}:$remoteRelease/web/"
  if ($LASTEXITCODE -ne 0) { throw "Web upload failed" }
  scp -r -P $Port -i $Key "$project\dist\admin\*" "root@${Server}:$remoteRelease/admin/"
  if ($LASTEXITCODE -ne 0) { throw "Admin upload failed" }

  ssh -p $Port -i $Key "root@$Server" "chown -R www:www '$remoteRelease' && ln -sfn '$remoteRelease/web' /www/wwwroot/ikumep.cn-current-web && ln -sfn '$remoteRelease/admin' /www/wwwroot/ikumep.cn-current-admin"
  if ($LASTEXITCODE -ne 0) { throw "Atomic release switch failed" }

  $webResponse = curl.exe --resolve "ikumep.cn:443:$Server" --connect-timeout 5 --max-time 20 -fsS "https://ikumep.cn/"
  $adminResponse = curl.exe --resolve "897kg.cc:443:$Server" --connect-timeout 5 --max-time 20 -fsS "https://897kg.cc/dhang/admin/"
  $apiStatus = curl.exe --resolve "897kg.cc:443:$Server" --connect-timeout 5 --max-time 20 -sS -o NUL -w "%{http_code}" "https://897kg.cc/api/v1/site"
  $webHealthy = [regex]::IsMatch(($webResponse -join "`n"), '/assets/index-[^" ]+\.js')
  $adminHealthy = [regex]::IsMatch(($adminResponse -join "`n"), '/dhang/assets/index-[^" ]+\.js')
  $apiHealthy = "$apiStatus".Trim() -eq "200"
  Write-Host "Health check: web=$webHealthy admin=$adminHealthy api=$apiHealthy"
  if (-not $webHealthy -or -not $adminHealthy -or -not $apiHealthy) {
    if ($previousWeb -and $previousAdmin) {
      ssh -p $Port -i $Key "root@$Server" "ln -sfn '$previousWeb' /www/wwwroot/ikumep.cn-current-web && ln -sfn '$previousAdmin' /www/wwwroot/ikumep.cn-current-admin"
    }
    throw "Online health check failed; previous release restored"
  }
  Write-Host "Release $release activated. Rollback uses the previous directory in /www/wwwroot/ikumep-releases/."
}
finally {
  Pop-Location
}
