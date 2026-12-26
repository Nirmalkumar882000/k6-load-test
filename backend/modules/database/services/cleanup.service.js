'use strict';

const fs = require('fs');
const path = require('path');
const { getOrConnectAdapter } = require('./connection.service');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const CLEANUP_HISTORY_PATH = path.join(ROOT_DIR, 'load-testing', 'data', 'db-cleanup-history.json');

function readCleanupHistory() {
  if (!fs.existsSync(CLEANUP_HISTORY_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(CLEANUP_HISTORY_PATH, 'utf8'));
  } catch (_) {
    return [];
  }
}

function appendCleanupHistory(entry) {
  const list = readCleanupHistory();
  list.unshift(entry);
  fs.mkdirSync(path.dirname(CLEANUP_HISTORY_PATH), { recursive: true });
  fs.writeFileSync(CLEANUP_HISTORY_PATH, JSON.stringify(list.slice(0, 50), null, 2), 'utf8');
}

async function previewCleanup({ connectionId, directConfig, testRunId = null }) {
  const adapter = await getOrConnectAdapter(connectionId, directConfig);
  const affectedCount = await adapter.countTestData(testRunId || null);
  return {
    ok: true,
    testRunId: testRunId || 'ALL_K6_TEST_RUNS',
    affectedCount,
  };
}

async function executeCleanup({ connectionId, directConfig, testRunId = null, confirmed = false }) {
  if (!confirmed) {
    const err = new Error('Explicit confirmation is required before deleting K6 test data.');
    err.statusCode = 400;
    throw err;
  }

  const adapter = await getOrConnectAdapter(connectionId, directConfig);
  const res = await adapter.cleanupTestData(testRunId || null);

  const entry = {
    cleanedAt: new Date().toISOString(),
    dbType: adapter.config.type,
    connectionName: adapter.config.name,
    testRunId: testRunId || 'ALL_K6_TEST_RUNS',
    deletedCount: res.deleted,
    target: res.table || res.collection,
  };
  appendCleanupHistory(entry);

  return Object.assign({ ok: true }, entry);
}

module.exports = {
  previewCleanup,
  executeCleanup,
  readCleanupHistory,
};
