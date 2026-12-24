param(
  [string]$EnvName = "local",
  [int]$IntervalSeconds = 5,
  [string]$OutFile = "reports/raw/pg-metrics.json",
  [switch]$Once
)

if ($Once) {
  node database/postgres-monitor.js --once --env $EnvName
} else {
  node database/postgres-monitor.js --interval ($IntervalSeconds * 1000) --env $EnvName --out $OutFile
}
