#!/usr/bin/env bash
# Collects Docker container metrics (CPU, RAM, NetIO, Restarts, Health) on Linux UAT servers.
set -euo pipefail

BACKEND_CONTAINER="${DOCKER_BACKEND_CONTAINER:-kanchi-nestjs-api-uat}"
DB_CONTAINER="${DOCKER_DB_CONTAINER:-kanchi-postgres-uat}"
INTERVAL="${1:-5}"
OUT_FILE="${2:-}"

echo "Monitoring Docker containers: $BACKEND_CONTAINER, $DB_CONTAINER (interval=${INTERVAL}s)"

while true; do
  TS=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
  STATS=$(docker stats "$BACKEND_CONTAINER" "$DB_CONTAINER" --no-stream --format "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}|{{.NetIO}}" 2>/dev/null || true)
  if [ -n "$OUT_FILE" ]; then
    echo "[$TS] $STATS" >> "$OUT_FILE"
  else
    echo "[$TS]"
    echo "$STATS"
  fi
  sleep "$INTERVAL"
done
