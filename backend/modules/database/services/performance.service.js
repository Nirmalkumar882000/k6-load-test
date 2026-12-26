'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createAdapter, getConnectionById } = require('./connection.service');
const { validateConnectionConfig } = require('../validators/connection.validator');
const { generateSyntheticRecords } = require('./seed.service');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const PERF_HISTORY_PATH = path.join(ROOT_DIR, 'load-testing', 'data', 'db-perf-history.json');

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return Number(sorted[Math.max(0, Math.min(sorted.length - 1, idx))].toFixed(2));
}

function summarizeLatencies(latencies) {
  if (!latencies.length) {
    return { avgMs: 0, minMs: 0, maxMs: 0, p50Ms: 0, p90Ms: 0, p95Ms: 0, p99Ms: 0 };
  }
  const sorted = latencies.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    avgMs: Number((sum / sorted.length).toFixed(2)),
    minMs: Number(sorted[0].toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    p50Ms: percentile(sorted, 50),
    p90Ms: percentile(sorted, 90),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
  };
}

function readPerfHistory() {
  if (!fs.existsSync(PERF_HISTORY_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(PERF_HISTORY_PATH, 'utf8'));
  } catch (_) {
    return [];
  }
}

function appendPerfHistory(entry) {
  const list = readPerfHistory();
  list.unshift(entry);
  fs.mkdirSync(path.dirname(PERF_HISTORY_PATH), { recursive: true });
  fs.writeFileSync(PERF_HISTORY_PATH, JSON.stringify(list.slice(0, 50), null, 2), 'utf8');
}

async function runDatabaseBenchmark({
  connectionId,
  directConfig,
  concurrentUsers = 5,
  iterations = 10,
  batchSize = 50,
}) {
  const cfg = connectionId ? getConnectionById(connectionId) : validateConnectionConfig(directConfig);
  if (!cfg) throw new Error('Database connection configuration not found');

  const safeConcurrency = Math.min(50, Math.max(1, parseInt(concurrentUsers, 10)));
  const safeIterations = Math.min(100, Math.max(1, parseInt(iterations, 10)));
  const safeBatch = Math.min(500, Math.max(10, parseInt(batchSize, 10)));
  const testRunId = `perf-${cfg.type}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

  const adapter = createAdapter(Object.assign({}, cfg, { poolSize: Math.max(safeConcurrency, cfg.poolSize || 10) }));
  const opLatencies = { insert: [], select: [], update: [], delete: [], bulkInsert: [] };
  let totalOps = 0;
  let failedOps = 0;

  try {
    const connTest = await adapter.testConnection();
    await adapter.ensureTestSchema();

    // 1. Bulk Insert Benchmark
    const bulkData = generateSyntheticRecords(safeBatch, testRunId);
    const bulkStart = performance.now();
    await adapter.insertTestData(bulkData.rows, safeBatch);
    opLatencies.bulkInsert.push(performance.now() - bulkStart);
    totalOps += 1;

    // 2. Concurrent CRUD Benchmark
    const benchStart = performance.now();
    const workers = Array.from({ length: safeConcurrency }, async (_, workerIdx) => {
      for (let it = 0; it < safeIterations; it++) {
        const uid = `${testRunId}-w${workerIdx}-i${it}`;
        const row = {
          userId: uid,
          username: `bench_${workerIdx}_${it}`,
          email: `bench_${workerIdx}_${it}@kanchi-k6.test`,
          mobile: String(9100000000 + workerIdx * 1000 + it),
          role: 'student',
          createdAt: new Date().toISOString(),
          testRunId,
        };

        for (const [opName, fn] of [
          ['insert', () => adapter.insertTestData([row], 1)],
          ['select', () => adapter.queryTestData(testRunId, 10)],
          ['update', () => adapter.updateTestRecord(uid, 'verified_perf')],
          ['delete', () => adapter.deleteTestRecord(uid)],
        ]) {
          totalOps += 1;
          const t0 = performance.now();
          try {
            await fn();
            opLatencies[opName].push(performance.now() - t0);
          } catch (_) {
            failedOps += 1;
          }
        }
      }
    });

    await Promise.all(workers);
    const totalDurationSec = Math.max(0.01, (performance.now() - benchStart) / 1000);
    const poolMetrics = await adapter.getConnectionMetrics().catch(() => ({}));

    // Clean up benchmark's own synthetic rows automatically
    await adapter.cleanupTestData(testRunId).catch(() => {});

    const allLatencies = [
      ...opLatencies.insert,
      ...opLatencies.select,
      ...opLatencies.update,
      ...opLatencies.delete,
    ];

    const summary = {
      id: testRunId,
      executedAt: new Date().toISOString(),
      dbType: cfg.type,
      connectionName: cfg.name,
      dbVersion: connTest.version,
      connectionLatencyMs: connTest.latencyMs,
      concurrentUsers: safeConcurrency,
      iterationsPerUser: safeIterations,
      batchSize: safeBatch,
      totalOps,
      failedOps,
      errorRatePercent: totalOps > 0 ? Number(((failedOps / totalOps) * 100).toFixed(2)) : 0,
      throughputOpsPerSec: Number((totalOps / totalDurationSec).toFixed(2)),
      overallLatency: summarizeLatencies(allLatencies),
      operations: {
        insert: summarizeLatencies(opLatencies.insert),
        select: summarizeLatencies(opLatencies.select),
        update: summarizeLatencies(opLatencies.update),
        delete: summarizeLatencies(opLatencies.delete),
        bulkInsertMs: Number((opLatencies.bulkInsert[0] || 0).toFixed(2)),
        bulkThroughputRowsPerSec: opLatencies.bulkInsert[0]
          ? Number(((safeBatch / opLatencies.bulkInsert[0]) * 1000).toFixed(2))
          : 0,
      },
      poolMetrics,
    };

    appendPerfHistory(summary);
    return summary;
  } finally {
    await adapter.disconnect().catch(() => {});
  }
}

module.exports = {
  runDatabaseBenchmark,
  readPerfHistory,
};
