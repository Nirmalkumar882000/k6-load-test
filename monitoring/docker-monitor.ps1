<#
.SYNOPSIS
  Collects Docker container resource metrics (CPU, Memory, Network, Restarts, Health)
  for NestJS backend and PostgreSQL containers on Windows.
#>
param(
  [string]$BackendContainer = $(if ($env:DOCKER_BACKEND_CONTAINER) { $env:DOCKER_BACKEND_CONTAINER } else { "kanchi-nestjs-api" }),
  [string]$DbContainer = $(if ($env:DOCKER_DB_CONTAINER) { $env:DOCKER_DB_CONTAINER } else { "kanchi-postgres" }),
  [int]$IntervalSeconds = 5,
  [string]$OutFile = "",
  [switch]$Once
)

$ErrorActionPreference = "SilentlyContinue"

function Get-ContainerSample($name) {
  $statsLine = docker stats $name --no-stream --format "{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}|{{.NetIO}}" 2>$null
  if (-not $statsLine) {
    return $null
  }
  $parts = $statsLine -split '\|'
  $restartCount = docker inspect -f "{{.RestartCount}}" $name 2>$null
  $healthStatus = docker inspect -f "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}" $name 2>$null
  $memLimitBytes = docker inspect -f "{{.HostConfig.Memory}}" $name 2>$null
  $nanoCpus = docker inspect -f "{{.HostConfig.NanoCpus}}" $name 2>$null

  $cpuPct = [double]($parts[0] -replace '%', '').Trim()
  $memPct = [double]($parts[2] -replace '%', '').Trim()

  return @{
    container = $name
    cpuPercent = $cpuPct
    memUsage = $parts[1].Trim()
    memPercent = $memPct
    memLimitMB = if ($memLimitBytes -and [long]$memLimitBytes -gt 0) { [math]::Round([long]$memLimitBytes / 1MB, 1) } else { $null }
    cpuLimitCores = if ($nanoCpus -and [long]$nanoCpus -gt 0) { [math]::Round([long]$nanoCpus / 1e9, 2) } else { $null }
    netIO = $parts[3].Trim()
    restartCount = [int]($restartCount)
    health = if ($healthStatus) { $healthStatus.Trim() } else { "unknown" }
  }
}

$store = @{
  status = "NOT_COLLECTED"
  backendContainer = $BackendContainer
  dbContainer = $DbContainer
  samples = @()
  lastReason = $null
}

function Collect-Once {
  $ts = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $be = Get-ContainerSample $BackendContainer
  $db = Get-ContainerSample $DbContainer

  if ($be -or $db) {
    $store.status = "COLLECTED"
    $store.lastReason = $null
    $store.samples += @{
      timestamp = $ts
      backend = $be
      database = $db
    }
  } else {
    $store.lastReason = "Docker daemon or target containers ($BackendContainer, $DbContainer) not running."
  }

  if ($OutFile) {
    $dir = Split-Path -Parent $OutFile
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $store | ConvertTo-Json -Depth 6 | Set-Content -Path $OutFile -Encoding UTF8
  }
}

Collect-Once
if ($Once) {
  $store | ConvertTo-Json -Depth 6
  exit 0
}

while ($true) {
  Start-Sleep -Seconds $IntervalSeconds
  Collect-Once
}
