param(
  [ValidateSet("smoke", "load", "stress", "spike", "endurance", "api")]
  [string]$TestType = "smoke",
  [string]$Api = "",
  [switch]$Yes
)

$cmdArgs = @("scripts/run-test.js", "--env", "local", "--type", $TestType)
if ($Api) { $cmdArgs += @("--api", $Api) }
if ($Yes) { $cmdArgs += "--yes" }

Write-Host "Running Kanchi School $TestType test against LOCAL environment..." -ForegroundColor Cyan
node @cmdArgs
exit $LASTEXITCODE
