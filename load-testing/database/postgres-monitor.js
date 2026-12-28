#!/usr/bin/env node
/**
 * Database Performance Monitoring Collector (PostgreSQL, MySQL, MariaDB, MongoDB)
 * Collects live DB connection pool & query load metrics during a K6 REST API test:
 *   1. If --db-id <id> (or saved connection in db-connections.enc.json) is available,
 *      uses native Node drivers via backend/modules/database adapters (no psql/Docker needed).
 *   2. Otherwise falls back to local `psql` CLI or `docker exec`.
 *
 * Usage:
 *   node database/postgres-monitor.js --once
 *   node database/postgres-monitor.js --db-id postgres-abc123 --interval 5000 --out reports/raw/pg-metrics.json
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function parseArgs(argv) {
  const args = {
    once: false,
    interval: 5000,
    out: null,
    env: process.env.K6_ENV || 'local',
    dbId: process.env.K6_DB_CONNECTION_ID || 'auto',
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--once') args.once = true;
    else if (argv[i] === '--interval' && argv[i + 1]) args.interval = parseInt(argv[++i], 10);
    else if (argv[i] === '--out' && argv[i + 1]) args.out = argv[++i];
    else if (argv[i] === '--env' && argv[i + 1]) args.env = argv[++i];
    else if (argv[i] === '--db-id' && argv[i + 1]) args.dbId = argv[++i];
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

function queryPostgresCli(dbCfg) {
  const env = Object.assign({}, process.env);
  if (dbCfg.password) env.PGPASSWORD = dbCfg.password;

  try {
    const out = execFileSync(
      'psql',
      ['-h', dbCfg.host, '-p', dbCfg.port, '-U', dbCfg.user, '-d', dbCfg.database, '-t', '-A', '-c', HEALTH_QUERY],
      { env, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }
    ).trim();
    if (out) return { status: 'collected', data: JSON.parse(out) };
  } catch (_) {}

  if (dbCfg.dockerContainer) {
    try {
      const out = execFileSync(
        'docker',
        ['exec', dbCfg.dockerContainer, 'psql', '-U', dbCfg.user, '-d', dbCfg.database, '-t', '-A', '-c', HEALTH_QUERY],
        { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] }
      ).trim();
      if (out) return { status: 'collected', data: JSON.parse(out) };
    } catch (_) {}
  }

  return {
    status: 'NOT_COLLECTED',
    reason: 'Database monitor unreachable. Select a saved connection from Databases & Test Data or check PGHOST/PGUSER/Docker.',
    data: null,
  };
}

function loadSavedAdapter(dbId) {
  try {
    const connService = require('../../backend/modules/database/services/connection.service');
    const savedList = connService.listConnections();
    if (!savedList || savedList.length === 0) return null;

    let targetId = dbId;
    if (!targetId || targetId === 'auto') {
      targetId = savedList[0].id;
    }
    const cfg = connService.getConnectionById(targetId);
    if (!cfg) return null;
    const adapter = connService.createAdapter(cfg);
    return { adapter, cfg };
  } catch (_) {
    return null;
  }
}

async function querySavedAdapter(entry) {
  const { adapter, cfg } = entry;
  try {
    if (cfg.type === 'postgres') {
      const pool = await adapter.connect();
      const res = await pool.query(HEALTH_QUERY.replace(/::text;?$/, ' AS payload'));
      const raw = res.rows[0] && (res.rows[0].payload || Object.values(res.rows[0])[0]);
      const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return { status: 'collected', data };
    }

    const metrics = await adapter.getConnectionMetrics();
    return {
      status: 'collected',
      data: {
        timestamp: Date.now(),
        available: true,
        max_connections: metrics.maxConnections || 0,
        total_connections: metrics.totalConnections || 0,
        active_connections: metrics.activeConnections || 0,
        idle_connections: metrics.idleConnections || 0,
        idle_in_transaction: 0,
        connection_utilization_pct: metrics.utilizationPercent || 0,
        xact_commit: 0,
        xact_rollback: 0,
        deadlocks: 0,
        blocked_locks: 0,
        slow_queries_active: 0,
        avg_query_time_ms: null,
      },
    };
  } catch (err) {
    return {
      status: 'NOT_COLLECTED',
      reason: `Saved ${cfg.type} connection (${cfg.name || cfg.host}) failed: ${err.message}`,
      data: null,
    };
  }
}

function writeSnapshot(outPath, payload) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.dbId === 'none') {
    const skipped = {
      status: 'NOT_COLLECTED',
      environment: args.env,
      samples: [],
      lastReason: 'Database monitoring skipped (None selected).',
    };
    if (args.out) writeSnapshot(args.out, skipped);
    process.exit(0);
  }

  const savedEntry = loadSavedAdapter(args.dbId);
  const dbCfg = loadDbConfig(args.env);
  const store = {
    status: 'NOT_COLLECTED',
    environment: args.env,
    dbType: savedEntry ? savedEntry.cfg.type : 'postgres',
    connectionName: savedEntry ? (savedEntry.cfg.name || savedEntry.cfg.database || savedEntry.cfg.host) : null,
    host: savedEntry ? (savedEntry.cfg.host || 'uri') : dbCfg.host,
    database: savedEntry ? savedEntry.cfg.database : dbCfg.database,
    samples: [],
    lastReason: null,
  };

  let inFlight = false;
  async function collectOnce() {
    if (inFlight) return null;
    inFlight = true;
    try {
      const res = savedEntry ? await querySavedAdapter(savedEntry) : queryPostgresCli(dbCfg);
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
    } finally {
      inFlight = false;
    }
  }

  const first = await collectOnce();
  if (args.once) {
    console.log(JSON.stringify(first, null, 2));
    if (savedEntry) {
      try { await savedEntry.adapter.disconnect(); } catch (_) {}
    }
    process.exit(0);
  }

  const timer = setInterval(() => {
    collectOnce().catch(() => {});
  }, args.interval);

  const shutdown = async () => {
    clearInterval(timer);
    await collectOnce().catch(() => {});
    if (savedEntry) {
      try { await savedEntry.adapter.disconnect(); } catch (_) {}
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
