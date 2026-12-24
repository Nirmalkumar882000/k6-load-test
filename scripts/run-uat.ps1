param(
  [ValidateSet("smoke", "load", "stress", "spike", "endurance", "api")]
  [string]$TestType = "smoke",
  [string]$Api = "",
  [switch]$Yes
)

Write-Host "WARNING: Targeting UAT Server! Ensure UAT team is notified and dedicated test accounts are used." -ForegroundColor Yellow

$cmdArgs = @("scripts/run-test.js", "--env", "uat", "--type", $TestType)
if ($Api) { $cmdArgs += @("--api", $Api) }
if ($Yes) { $cmdArgs += "--yes" }

node @cmdArgs
exit $LASTEXITCODE
