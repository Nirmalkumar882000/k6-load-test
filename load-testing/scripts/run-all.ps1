param(
  [string]$EnvName = "local"
)

Write-Host "Running all individual Kanchi School API tests sequentially on $EnvName..." -ForegroundColor Cyan
$apis = @("login")

foreach ($api in $apis) {
  Write-Host "`n--- Testing API: $api ---" -ForegroundColor Green
  node scripts/run-test.js --env $EnvName --type api --api $api --yes
  if ($LASTEXITCODE -ne 0) {
    Write-Host "API test '$api' exited with code $LASTEXITCODE" -ForegroundColor Yellow
  }
}

Write-Host "`n--- API-Wise Comparison ---" -ForegroundColor Cyan
node scripts/compare-reports.js
