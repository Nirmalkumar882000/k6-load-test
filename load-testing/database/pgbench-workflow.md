# Optional `pgbench` Direct PostgreSQL Benchmarking Workflow

> **Important:** K6 tests the Kanchi School application through its NestJS HTTP APIs. Use `pgbench` **only** as an optional, separate workflow to measure raw PostgreSQL connection handling and read throughput—never against production, and never using destructive write workloads on real school data.

## 1. Prerequisites

- PostgreSQL client tools (`pgbench`, `psql`) installed or accessible via Docker (`docker exec <db-container> pgbench ...`).
- Dedicated non-production database or read-only (`-S`) benchmark mode.

## 2. Read-Only Connection & Query Throughput Benchmark

Test how PostgreSQL handles 100 concurrent connections executing simple SELECTs for 60 seconds:

```bash
# Via local psql/pgbench (uses PGHOST, PGPORT, PGUSER, PGDATABASE, PGPASSWORD env vars)
pgbench -c 100 -j 4 -T 60 -S -M prepared

# Via Docker container
docker exec -e PGPASSWORD="$PGPASSWORD" kanchi-postgres \
  pgbench -U postgres_monitor -d kanchi_school -c 100 -j 4 -T 60 -S -M prepared
```

## 3. Connection Establishment Overhead Test (`-C`)

To simulate applications without connection pooling (or misconfigured pooling) opening a new connection per transaction:

```bash
pgbench -c 50 -j 4 -T 30 -S -C
```

Compare TPS with `-C` vs without `-C` to quantify the value of TypeORM connection pooling and PgBouncer.

## 4. Safety Rules

- **Do NOT** run `pgbench -i` (initialize) against an existing Kanchi School database—it creates `pgbench_*` tables. Use an isolated scratch database if initializing.
- **Always** use `-S` (select-only) when running against UAT or staging databases.
- Monitor `pg_stat_activity` and host CPU/RAM during the run.
