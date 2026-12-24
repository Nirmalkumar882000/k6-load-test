#!/usr/bin/env node
/**
 * PostgreSQL Performance Monitoring Collector
 * Runs read-only SQL queries via psql or Docker exec without exposing passwords
 * in logs, and outputs structured JSON snapshots for the report generator.
 *
 * Usage:
 *   node database/postgres-monitor.js --once
 *   node database/postgres-monitor.js --interval 5000 --out reports/raw/pg-metrics.json
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function parseArgs(argv) {
  const args = { once: false, interval: 5000, out: null, env: process.env.K6_ENV || 'local' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--once') args.once = true;
    else if (argv[i] === '--interval' && argv[i + 1]) args.interval = parseInt(argv[++i], 10);
    else if (argv[i] === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (argv[i] === '--env' && argv[i + 1]) args.env = argv[++i];
  }
  return args;
}

function loadDbConfig(envName) {
  const envFile = path.resolve(__dirname, '..', 'config', 'environments', `${envName}.json`);
  let cfg = { host: 'localhost', port: 5432, database: 'kanchi_school', user: 'postgres_monitor', dockerContainer: 'kanchi-postgres' };
  if (fs.existsSync(envFile)) {
    const parsed = JSON.parse(fs.readFileSync(envFile, 'utf8'));
    if (parsed.database) cfg = Object.assign(cfg, parsed.database);
  }
  return {
    host: process.env.PGHOST || cfg.host,
    port: String(process.env.PGPORT || cfg.port),
    database: process.env.PGDATABASE || cfg.database,
    user: process.env.PGUSER || cfg.user,
    password: process.env.PGPASSWORD || '',
    dockerContainer: process.env.DOCKER_DB_CONTAINER || cfg.dockerContainer,
  };
}

const HEALTH_QUERY = `
SELECT json_build_object(
  'timestamp', EXTRACT(EPOCH FROM NOW())::bigint * 1000,
  'available', true,
  'max_connections', (SELECT setting::int FROM pg_settings WHERE name = 'max_connections'),
  'total_connections', (SELECT COUNT(*)::int FROM pg_stat_activity),
  'active_connections', (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'active'),
  'idle_connections', (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'idle'),
  'idle_in_transaction', (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'idle in transaction'),
  'connection_utilization_pct', ROUND(
    (SELECT COUNT(*)::numeric FROM pg_stat_activity) * 100.0 /
    NULLIF((SELECT setting::numeric FROM pg_settings WHERE name = 'max_connections'), 0), 2
  ),
  'xact_commit', (SELECT COALESCE(xact_commit, 0) FROM pg_stat_database WHERE datname = current_database()),
  'xact_rollback', (SELECT COALESCE(xact_rollback, 0) FROM pg_stat_database WHERE datname = current_database()),
  'deadlocks', (SELECT COALESCE(deadlocks, 0) FROM pg_stat_database WHERE datname = current_database()),
  'blocked_locks', (SELECT COUNT(*)::int FROM pg_locks WHERE NOT granted),
  'slow_queries_active', (
    SELECT COUNT(*)::int FROM pg_stat_activity
    WHERE state = 'active' AND query_start IS NOT NULL AND pid <> pg_backend_pid()
      AND EXTRACT(EPOCH FROM (NOW() - query_start)) * 1000 > 200
  ),
  'avg_query_time_ms', (
    SELECT CASE
      WHEN EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_stat_statements')
      THEN (SELECT COALESCE(ROUND(AVG(mean_exec_time)::numeric, 2), 0) FROM pg_stat_statements WHERE calls > 0)
      ELSE NULL
    END
  )
)::text;
`.trim();

function queryPostgres(dbCfg) {
  const env = Object.assign({}, process.env);
  if (dbCfg.password) env.PGPASSWORD = dbCfg.password;

  // 1. Try local psql binary
  try {
    const out = execFileSync(
      'psql',
      ['-h', dbCfg.host, '-p', dbCfg.port, '-U', dbCfg.user, '-d', dbCfg.database, '-t', '-A', '-c', HEALTH_QUERY],
      { env, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim();
    if (out) return { status: 'collected', data: JSON.parse(out) };
  } catch (_) {
    // Fallback to docker exec
  }

  // 2. Try docker exec on configured PostgreSQL container
  if (dbCfg.dockerContainer) {
    try {
      const out = execFileSync(
        'docker',
        ['exec', dbCfg.dockerContainer, 'psql', '-U', dbCfg.user, '-d', dbCfg.database, '-t', '-A', '-c', HEALTH_QUERY],
        { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }
      ).trim();
      if (out) return { status: 'collected', data: JSON.parse(out) };
    } catch (_) {
      // Docker container not reachable
    }
  }

  return {
    status: 'NOT_COLLECTED',
    reason: 'PostgreSQL server unreachable via psql or Docker container (check PGHOST/PGUSER or Docker status).',
    data: null,
  };
}

function writeSnapshot(outPath, payload) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
}

function main() {
  const args = parseArgs(process.argv);
  const dbCfg = loadDbConfig(args.env);
  const store = {
    status: 'NOT_COLLECTED',
    environment: args.env,
    host: dbCfg.host,
    database: dbCfg.database,
    samples: [],
    lastReason: null,
  };

  function collectOnce() {
    const res = queryPostgres(dbCfg);
    if (res.status === 'collected' && res.data) {
      store.status = 'COLLECTED';
      store.samples.push(res.data);
      store.lastReason = null;
    } else {
      store.lastReason = res.reason;
    }
    if (args.out) {
      writeSnapshot(args.out, store);
    }
    return res;
  }

  const first = collectOnce();
  if (args.once) {
    console.log(JSON.stringify(first, null, 2));
    process.exit(0);
  }

  const timer = setInterval(collectOnce, args.interval);
  const shutdown = () => {
    clearInterval(timer);
    collectOnce();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
