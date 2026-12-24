# Prometheus & Grafana Monitoring Stack

## 1. Required Exporters & Integrations

| Dashboard | Required Exporter / Integration | Port | Metrics Prefix |
|---|---|---|---|
| **K6 Performance Metrics** | K6 Prometheus Remote Write (`k6 run -o experimental-prometheus-rw`) | 9090 | `k6_http_reqs_total`, `k6_http_req_duration_seconds`, `k6_vus` |
| **PostgreSQL Metrics** | `prometheuscommunity/postgres-exporter` | 9187 | `pg_stat_activity_count`, `pg_stat_database_*`, `pg_settings_max_connections` |
| **Docker Resource Metrics** | `cadvisor` + `node-exporter` | 8080 / 9100 | `container_cpu_usage_seconds_total`, `container_memory_working_set_bytes` |
| **NestJS API Metrics** | NestJS `/metrics` endpoint (`monitoring/nestjs/typeorm-metrics.service.ts`) | 3000 | `typeorm_pool_*`, `typeorm_query_errors_total` |

## 2. Starting the Monitoring Stack

```bash
docker compose -f docker-compose.monitoring.yml up -d
```

- **Grafana:** http://localhost:3001 (default `admin` / `admin`)
- **Prometheus:** http://localhost:9090

## 3. Streaming K6 Metrics Live to Prometheus

```bash
K6_PROMETHEUS_RW_SERVER_URL=http://localhost:9090/api/v1/write k6 run -o experimental-prometheus-rw tests/load-test.js
```
