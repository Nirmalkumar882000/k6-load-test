#!/usr/bin/env bash
# Linux UAT wrapper for PostgreSQL performance monitoring
set -euo pipefail

ENV_NAME="${1:-uat}"
INTERVAL_MS="${2:-5000}"
OUT_FILE="${3:-reports/raw/pg-metrics.json}"

node database/postgres-monitor.js --env "$ENV_NAME" --interval "$INTERVAL_MS" --out "$OUT_FILE"
