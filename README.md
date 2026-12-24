# Kanchi School — Professional K6 API & Database Performance Testing Framework

A structured, configurable, reusable performance testing framework built with **Grafana k6, JavaScript, Node.js, PostgreSQL monitoring, Docker, Prometheus, and Grafana** to validate whether the Kanchi School backend (NestJS + TypeORM + PostgreSQL) can reliably handle **1,000 concurrent virtual users**.

---

## 1. Prerequisites

- **Node.js** >= 18.0.0 (`node -v`)
- **Grafana k6** >= 0.49 (`k6 version`)
- **Docker & Docker Compose** (optional, for monitoring stack and local DB/backend stats)
- **PostgreSQL client (`psql`)** or Docker container access for DB monitoring

---

## 2. Quick Start

```powershell
# 1. Copy environment template and configure your target URLs / DB monitor user
Copy-Item .env.example .env

# 2. Generate 1,000 synthetic test accounts in data/users.csv
npm run data:generate

# 3. Validate all JSON configurations and test data
npm run validate:config

# 4. Run a smoke test against local environment
npm run test:smoke

# 5. Generate a demonstration sample report (clearly labeled DEMONSTRATION DATA)
node utils/report-generator.js --demo
```

---

## 3. Adding a New API (Zero Framework Code Changes)

1. Create `config/apis/<new-api>.json`:
```json
{
  "id": "fees",
  "name": "Fees API",
  "method": "GET",
  "baseUrl": null,
  "endpoint": "/api/fees",
  "headers": { "Accept": "application/json" },
  "queryParams": { "term": "2026-T2" },
  "payload": null,
  "authRequired": true,
  "reuseSessionToken": true,
  "expectedStatus": 200,
  "validation": { "requiredFields": ["data"], "jsonOnly": true },
  "thresholds": { "p95": 900, "p99": 1800, "errorRate": 1 },
  "execution": { "vus": 30, "duration": "30s", "rampUp": "5s", "rampDown": "5s" },
  "tags": { "api": "fees", "module": "finance", "operation": "read" }
}
```
2. Add `"fees"` to `config/apis/registry.json`.
3. Register `API_FILES.fees = open('../config/apis/fees.json')` in `utils/config-loader.js` (required by K6's static `open()` init-context bundler).
4. Run it immediately:
```powershell
node scripts/run-test.js --type api --api fees --env local
```

---

## 4. Available Commands

### Test Suites
- `npm run test:smoke` — 1–10 VUs, validates auth, negative auth (401/403), and all APIs
- `npm run test:load` — Stepped load: `100 → 250 → 500 → 750 → 1,000 VUs`
- `npm run test:stress` — Pushes beyond 1,000 VUs up to safety limit (`1,200 VUs`)
- `npm run test:spike` — Sudden surge `50 → 1,000 → 50 VUs`
- `npm run test:endurance` — Sustained `500 VUs` soak test

### Environment Switching
- `npm run test:local`
- `npm run test:uat`
- `npm run test:staging`
- Override any environment URL dynamically: `BASE_URL=http://192.168.1.50:3000 npm run test:smoke`

### Individual APIs
- `npm run test:login`
- `npm run test:students`
- `npm run test:attendance`
- `npm run test:results`

### PowerShell Runners (Windows)
```powershell
.\scripts\run-local.ps1 -TestType smoke
.\scripts\run-uat.ps1 -TestType load
.\scripts\run-all.ps1 -EnvName local
.\scripts\generate-report.ps1 -Demo
```

### Reporting & Comparison
- Reports are automatically generated after every test in `reports/html/`, `reports/json/`, `reports/csv/`, and indexed in `reports/history/history.json`.
- Open any HTML report in a browser and click **Export / Print PDF** to save as PDF.
- Compare APIs, environments, and historical runs:
```powershell
npm run report:compare
```

---

## 5. Monitoring (PostgreSQL, TypeORM, Docker, Prometheus & Grafana)

- **PostgreSQL SQL Scripts:** `database/connection-check.sql`, `database/slow-queries.sql`, `database/connection-pool-check.sql`
- **PostgreSQL Collector:** `npm run monitor:pg` (or `monitoring/postgres-monitor.ps1` / `.sh`)
- **Optional `pgbench` Workflow:** See [database/pgbench-workflow.md](file:///c:/personal/k6/database/pgbench-workflow.md)
- **NestJS + TypeORM Guide & Metrics:** See [database/nestjs-typeorm-guide.md](file:///c:/personal/k6/database/nestjs-typeorm-guide.md) and [monitoring/nestjs/typeorm-metrics.service.ts](file:///c:/personal/k6/monitoring/nestjs/typeorm-metrics.service.ts)
- **Docker Resource Monitoring:** `npm run monitor:docker` (Windows) or `monitoring/docker-monitor.sh` (Linux UAT)
- **Prometheus + Grafana Stack:**
```powershell
docker compose -f docker-compose.monitoring.yml up -d
```
See [monitoring/grafana/README.md](file:///c:/personal/k6/monitoring/grafana/README.md) for dashboard & exporter details.

---

## 6. Safety Rules & Stopping a Running Test

- **Production is blocked** (`isProduction: true` or `K6_ENV=production` is rejected).
- **High-load confirmation:** Runs above 100 VUs, stress tests, and UAT runs require interactive confirmation (or `--yes` / `CONFIRM_HIGH_LOAD=true`).
- **VU ceiling:** Capped at `maxAllowedVUs` (default `1200`) in `config/test-config.json`.
- **Stopping a running test:** Press `Ctrl + C` in the terminal (K6 performs a graceful stop and saves partial metrics), or on Windows/Linux terminate the `k6` process (`Stop-Process -Name k6` in PowerShell or `pkill -SIGTERM k6` on Linux).
- **Incomplete monitoring policy:** If PostgreSQL or Docker monitoring metrics are unavailable, the report marks them `NOT COLLECTED` and will **never** mark the test as `PASS` (it reports `INCOMPLETE` or `FAIL`).
