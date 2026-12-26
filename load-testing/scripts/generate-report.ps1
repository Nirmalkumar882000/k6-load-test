param(
  [switch]$Demo,
  [string]$SummaryFile = "",
  [string]$TimeSeriesFile = "",
  [string]$EnvName = "local",
  [string]$TestType = "smoke"
)

if ($Demo) {
  node utils/report-generator.js --demo
} elseif ($SummaryFile) {
  $argsList = @("utils/report-generator.js", "--summary", $SummaryFile, "--env", $EnvName, "--type", $TestType)
  if ($TimeSeriesFile) { $argsList += @("--timeseries", $TimeSeriesFile) }
  node @argsList
} else {
  Write-Host "Usage: .\scripts\generate-report.ps1 -Demo  OR  -SummaryFile <path>" -ForegroundColor Yellow
}
