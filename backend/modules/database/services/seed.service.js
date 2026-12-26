'use strict';

const crypto = require('crypto');
const { getOrConnectAdapter } = require('./connection.service');

const ROLES = ['student', 'teacher', 'parent', 'agent'];

function generateSyntheticRecords(count = 1000, testRunId = null) {
  const safeCount = Math.min(50000, Math.max(1, parseInt(count, 10)));
  const runId = testRunId || `k6-run-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const rows = [];

  for (let i = 1; i <= safeCount; i++) {
    const padded = String(i).padStart(5, '0');
    rows.push({
      userId: `${runId}-u-${padded}`,
      username: `perf_user_${padded}`,
      email: `perf_user_${padded}@kanchi-k6.test`,
      mobile: String(9000000000 + (i % 999999999)),
      role: ROLES[i % ROLES.length],
      createdAt: nowIso,
      testRunId: runId,
    });
  }
  return { testRunId: runId, count: rows.length, rows };
}

function toCsvString(rows) {
  const header = 'user_id,username,email,mobile,role,created_at,test_run_id';
  const lines = rows.map(
    (r) => `${r.userId},${r.username},${r.email},${r.mobile},${r.role},${r.createdAt},${r.testRunId}`
  );
  return [header, ...lines].join('\n') + '\n';
}

async function seedToDatabase({ connectionId, directConfig, count = 1000, batchSize = 100, testRunId = null }) {
  const { testRunId: runId, rows } = generateSyntheticRecords(count, testRunId);
  const safeBatch = Math.min(1000, Math.max(10, parseInt(batchSize, 10)));
  const adapter = await getOrConnectAdapter(connectionId, directConfig);

  const start = performance.now();
  const result = await adapter.insertTestData(rows, safeBatch);
  const durationMs = Number((performance.now() - start).toFixed(2));

  return {
    ok: true,
    testRunId: runId,
    inserted: result.inserted,
    target: result.table || result.collection,
    batchSize: safeBatch,
    durationMs,
  };
}

module.exports = {
  generateSyntheticRecords,
  toCsvString,
  seedToDatabase,
};
