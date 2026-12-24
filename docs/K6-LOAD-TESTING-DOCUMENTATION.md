# Grafana k6 – Load & Performance Testing Documentation

## 1. Introduction to Grafana k6

Grafana k6 is an open-source, developer-friendly load and performance testing tool built using Go. It allows developers to write performance test scripts using JavaScript (ES Modules) and simulate hundreds or thousands of concurrent virtual users interacting with application APIs.

k6 helps evaluate an application's performance, reliability, scalability, response time, and stability under different traffic conditions, identifying bottlenecks before they affect real users in production.

### Key Objectives
- Measure API response times (`avg`, `min`, `max`, `P50`, `P90`, `P95`, `P99`) and throughput (`RPS`).
- Simulate both **Single-User** real-time functional checks and **Multi-User** concurrent traffic (up to `1,000` VUs).
- Support both **Website** (email/password + cookie/JWT) and **Mobile** (2-step Send OTP → Verify OTP) authentication flows.
- Identify slow APIs, rate-limiting (`HTTP 429`), database connection saturation, and container resource bottlenecks.
- Validate performance against configurable SLA thresholds and generate automated HTML, JSON, CSV, and History reports.

---

## 2. Why Use Grafana k6?

| Feature | Description |
|---|---|
| **High Performance** | Built with Go, enabling efficient load generation with low memory/CPU overhead. |
| **JavaScript-Based Testing** | Write and maintain modular test scripts using JavaScript ES Modules. |
| **Single & Multi-User Simulation** | Run exact 1-request checks (`--once`) or simulate `1,000` concurrent users (`--vus 1000`). |
| **Automated Thresholds** | Enforce pass/fail gates on P95/P99 latency, error rate, and functional checks. |
| **CI/CD Integration** | Execute via CLI/npm scripts with deterministic exit codes (`0` pass, non-zero fail). |
| **Rich Reporting** | Generates 13-section, 12-chart HTML reports, JSON raw summaries, CSV exports, and a unified History Dashboard. |
| **Grafana Integration** | Stream live k6 metrics to Prometheus (`K6_PROMETHEUS_RW_SERVER_URL`) and visualize in Grafana. |
| **Version Control** | Maintain configs, scenarios, and SQL monitors in Git alongside application code. |

---

## 3. Core k6 Concepts & Lifecycle

| Concept | Description |
|---|---|
| **Virtual Users (VUs)** | Simulated independent users executing test scripts concurrently. |
| **Iterations** | One complete execution of the `default()` function by a VU. |
| **Stages** | Define how VUs ramp up, hold steady, and ramp down over time. |
| **Checks** | Functional assertions (HTTP status `200`/`201`, valid JSON, required fields). |
| **Thresholds** | Pass/fail SLA criteria (e.g., `p(95)<1000`, `rate<0.01`, `rate>0.99`). |
| **Lifecycle** | `Init` → `Setup` → `Default` → `Teardown` → Report Generation. |

### k6 Test Lifecycle
1. **Init Stage:** Import libraries, load JSON configs and `SharedArray` CSV test data (`open()`).
2. **Setup Stage:** Optional one-time preparation (environment & target validation via `validate-config.js`).
3. **Default Stage:** Execute API requests and user journeys for each Virtual User (`default()`).
4. **Teardown Stage:** Stop background PostgreSQL & Docker monitors cleanly.
5. **Summary & Reporting:** Export K6 summary + time-series NDJSON and generate HTML, JSON, CSV, and `history-dashboard.html`.

---

## 4. Single-User vs Multi-User Execution Modes

### A. Single-User Mode (Real-Time Functional Check)
- Uses `--once` (`per-vu-iterations` executor: `1` VU, `1` iteration) and credentials from `.env` (`TEST_EMAIL` / `TEST_MOBILE`).
- Ideal for verifying endpoint availability, payload validation, and **1 real SMS OTP** without looping.

```powershell
# Website single-user login check
node scripts/run-test.js --api login --once --yes

# Mobile single-user Send OTP (sends 1 real OTP)
npm run test:send-otp

# Mobile single-user 2-step Login (Send OTP -> Verify OTP)
npm run test:mobile-otp
```

### B. Multi-User Mode (Concurrent Load & Simultaneous Burst)
- Uses `1,000` distinct synthetic accounts from `data/users.csv` (`perf_user_0001@kanchischool.test`..`perf_user_1000@kanchischool.test` and `9000000001`..`9000001000`) when `useUserFromCsv: true`.
- Prevents single-account rate-limit collisions and database row-lock bias.

```powershell
# 10 users each sending 1 request (10 total requests)
node scripts/run-test.js --api login --vus 10 --per-vu 1 --yes

# Simultaneous login burst (all 100 VUs hit at t=0)
npm run test:login:simultaneous
node scripts/run-test.js --api login --type simultaneous --vus 1000 --yes

# Progressive 5 -> 1,000 VU ramp on any API
npm run test:scale -- --api login
npm run test:scale -- --env logistic --api mobile-otp
```

---

## 5. Types of Performance Testing Scenarios

| No. | Test Scenario | Traffic Pattern | Purpose |
|---:|---|---|---|
| 1 | **Smoke Test** (`smoke`) | `5` VUs for `30s` | Validates availability, auth, and response structure. |
| 2 | **Load / Tiered Test** (`load` / `tiered`) | Stepped `100 → 250 → 500 → 750 → 1,000` VUs | Evaluates normal and peak target traffic capacity. |
| 3 | **Stress Test** (`stress`) | Gradual `250 → 1,200` VUs (safety limit) | Identifies breaking points and resource bottlenecks. |
| 4 | **Spike Test** (`spike`) | Sudden `50 → 1,000 → 50` VUs | Tests surge handling and post-spike recovery. |
| 5 | **Soak / Endurance Test** (`endurance` / `soak`) | Sustained `500` VUs for `30m` | Detects memory leaks and DB connection exhaustion. |
| 6 | **Simultaneous Burst** (`simultaneous`) | `N` VUs (`100`–`1,000`) all at `t=0` (`1` iter each) | Tests thundering-herd login / OTP bursts. |

Run all 5 standard scenarios sequentially with individual reports per scenario:
```powershell
npm run test:suite:login       # Website Login (5 individual reports)
npm run test:suite:mobile-otp  # Mobile OTP (5 individual reports)
```

---

## 6. Key Performance Metrics

- **Throughput (`http_reqs`):** Total requests, Actual RPS, Successful RPS, Failed RPS, Peak RPS, and Target RPS Achievement %.
- **Concurrency:** Configured Max VUs, Actual Active VUs, Peak Concurrent HTTP Requests in flight (interval-overlap), and HTTP Connection Reuse %. *(OS TCP sockets and PostgreSQL connections are tracked separately and never conflated with VUs.)*
- **Response Time (`http_req_duration`):** `Avg`, `Min`, `Max`, `P50`, `P90`, `P95`, `P99`, `Avg Success`, `Avg Failed`, plus DNS lookup, TCP connect, TLS handshake, TTFB (`http_req_waiting`), and download time.
- **HTTP Status & Error Analysis:** Exact counts and percentages for `200`, `201`, `400`, `401`, `403`, `404`, `408`, `429` (analyzed separately as rate-limiting), `500`, `502`, `503`, timeouts, and connection failures.
- **Functional Checks (`checks`):** Status code, valid JSON, and required response fields. *Note:* `http_req_failed` (transport/HTTP status failures) and `checks` (functional body/schema assertions) are tracked separately—a request can return HTTP 200 yet fail a functional check.
- **Terminal Trace Table (`--trace` / `--once` / `VUs <= 10`):** Prints `VU`, `Iter`, `Channel`, `Account / ID`, `Method`, `URL`, `Status`, `Time (ms)`, `Result`, and sanitized `Response`, plus `[STOPPED / FAILED AT]` on any failure.

### Authentication & API Tagging
- **Website:** Supports both HTTP-only cookie sessions (`Set-Cookie` managed per VU by K6's cookie jar) and Bearer JWT extraction (`accessToken` / `data.accessToken`), with per-VU token caching (`reuseSessionToken: true`).
- **Mobile:** Executes 2-step `POST /auth/send-otp` → `POST /auth/verify-otp` (`mobile-otp`).
- **API Tagging:** Every request is automatically tagged with `{ api, module, environment, method }` for per-API latency breakdown in reports and Grafana.

---

## 7. Project Architecture (Website & Mobile Separation)

```text
config/
  environments/          # local, uat, staging, custom, logistic
  apis/
    registry.json        # Registered website & mobile APIs
    website/             # login.json
    mobile/              # send-otp.json, verify-otp.json
  test-config.json       # Scenario profiles & safety ceilings
  thresholds.json        # API, Database, and Infrastructure SLA thresholds
data/
  users.csv              # 1,000 synthetic accounts (email + mobile)
  test-payloads/
    website/
    mobile/
scenarios/
  website/auth/          # login.js, auth-negative.js, authenticated-flow.js
  mobile/auth/           # mobile-otp.js
tests/                   # smoke, load, stress, spike, endurance, api-test
database/                # postgres-monitor.js, SQL scripts, seed-test-users.sql
monitoring/              # docker-monitor.ps1/.sh, prometheus, grafana dashboards
reports/
  html/website/          # Website HTML reports + latest-report.html
  html/mobile/           # Mobile HTML reports + latest-report.html
  html/history-dashboard.html  # Unified searchable history across all runs
  json/                  # Raw JSON reports
  csv/                   # CSV summaries
```

### Environment & Seed Data Commands
```powershell
npm run validate:config   # Pre-flight validation of all configs and users.csv
npm run data:generate     # Generate 1,000 synthetic accounts in data/users.csv
npm run data:seed         # Generate database/seed-test-users.sql & cleanup-test-users.sql
npm run report:history    # Rebuild unified HTML history dashboard
npm run report:compare    # Print CLI comparison table of recent runs
```

---

## 8. Performance Thresholds & SLA Validation

Thresholds define pass/fail gates in `config/thresholds.json` and per-API configs (`config/apis/website/*.json`, `config/apis/mobile/*.json`):

```javascript
export const options = {
  thresholds: {
    http_req_duration: ['p(95)<1000', 'p(99)<2000'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};
```

| Metric | Default Threshold | Purpose |
|---|---|---|
| **P95 Response Time** | `< 1000 ms` | Ensures 95% of requests respond within SLA. |
| **P99 Response Time** | `< 2000 ms` | Caps tail latency for slowest 1% of requests. |
| **Request Failure Rate** | `< 1%` | Maintains reliability under load. |
| **Functional Checks** | `> 99%` | Ensures responses return valid JSON and required fields. |
| **Target RPS / VUs** | Configurable (`--target-rps`, `--target-vus`) | Evaluates Expected vs Actual throughput (`NOT CONFIGURED` if unset). |

---

## 9. Monitoring & Grafana Stack

Start Prometheus, Grafana, `postgres-exporter`, `node-exporter`, and `cadvisor`:
```powershell
docker compose -f docker-compose.monitoring.yml up -d
```
- **Grafana:** `http://localhost:3001` (provisioned dashboards for K6, PostgreSQL, Docker, and NestJS TypeORM pool).
- **Prometheus:** `http://localhost:9090` (with `--web.enable-remote-write-receiver` for live K6 streaming).

---

## 10. Progressive Concurrency Validation Flow

Always validate progressively and inspect reports between stages:
1. `1` VU (`--once`) — Verify endpoint, payload, and response schema.
2. `5` VUs (`smoke`) — Verify basic concurrency and negative auth checks.
3. `10`–`50` VUs (`--per-vu 1` / `api`) — Verify rate limits and token reuse.
4. `100` → `250` → `500` → `750` → `1,000` VUs (`load` / `scale`) — Evaluate target capacity while monitoring PostgreSQL connections and Docker CPU/RAM.
5. `stress` / `spike` / `endurance` — Identify saturation limits, recovery, and memory/connection leaks.

To stop a running test safely at any time, press `Ctrl + C` (graceful stop) or run `Stop-Process -Name k6` in PowerShell.

---

## 11. Expected Benefits & Conclusion

### Expected Benefits
- Early identification of slow APIs, rate-limiting (`HTTP 429`), and backend bottlenecks.
- Visibility into concurrent-user handling (`VUs` vs `Concurrent HTTP Requests` vs `PostgreSQL Connections`).
- Automated 13-section, 12-chart HTML reports, JSON/CSV exports, and unified `history-dashboard.html`.
- Repeatable single-user and multi-user (`1,000` VUs) validation before production deployment.

### Conclusion
Combining modular k6 test scripts, configurable Website & Mobile environments, PostgreSQL/Docker monitoring, and automated reporting provides a maintainable, production-ready performance testing framework.
