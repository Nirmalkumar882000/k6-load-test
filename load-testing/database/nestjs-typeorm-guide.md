# NestJS + TypeORM PostgreSQL Connection Pooling & Monitoring Guide

## 1. Recommended TypeORM Pool Configuration

In your NestJS `TypeOrmModule.forRootAsync(...)` configuration, explicitly configure the underlying `pg` (`node-postgres`) connection pool:

```typescript
TypeOrmModule.forRootAsync({
  useFactory: () => ({
    type: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    username: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    extra: {
      // Pool size per NestJS instance (NOT per virtual user!)
      max: Number(process.env.DB_POOL_MAX || 25),
      min: Number(process.env.DB_POOL_MIN || 5),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
      statement_timeout: 10000,
      application_name: 'kanchi-nestjs-api',
    },
    maxQueryExecutionTime: 200, // Logs slow queries > 200ms
  }),
});
```

## 2. Why You Should NOT Blindly Increase `max_connections` or Pool Size

- **1,000 Virtual Users ≠ 1,000 DB Connections:** With proper pooling and fast queries (e.g., 10–30 ms), a pool of **20–40 connections per NestJS instance** can serve 1,000+ concurrent HTTP users.
- **Context Switching & Memory Overhead:** Every PostgreSQL backend process consumes ~5–10 MB RAM plus OS scheduling overhead. Setting `max_connections = 1000` without PgBouncer degrades throughput and risks OOM.
- **Formula:** `Total Pool Connections Across All NestJS Replicas <= (PostgreSQL max_connections - 15 reserved for admin/monitoring)`.
- If scaling horizontally across many NestJS containers, place **PgBouncer** (transaction pooling mode) in front of PostgreSQL.

## 3. Exposed Pool Metrics to Monitor

Monitor these metrics via `monitoring/nestjs/typeorm-metrics.service.ts` (or `/metrics` Prometheus endpoint):
1. `typeorm_pool_total_connections` — `pool.totalCount`
2. `typeorm_pool_idle_connections` — `pool.idleCount`
3. `typeorm_pool_waiting_requests` — `pool.waitingCount` (non-zero indicates pool saturation!)
4. `typeorm_query_duration_ms` — query execution histogram
5. `typeorm_query_errors_total` — failed queries / timeouts
6. `typeorm_connection_errors_total` — pool acquisition failures
