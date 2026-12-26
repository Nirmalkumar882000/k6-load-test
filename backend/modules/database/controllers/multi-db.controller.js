'use strict';

const { sendJson, readBody } = require('../../../utils/http.util');
const connService = require('../services/connection.service');
const seedService = require('../services/seed.service');
const perfService = require('../services/performance.service');
const cleanupService = require('../services/cleanup.service');

async function listConnections(_req, res) {
  return sendJson(res, 200, { connections: connService.listConnections() });
}

async function saveConnection(req, res) {
  const body = await readBody(req);
  const saved = connService.saveConnection(body);
  return sendJson(res, 200, { ok: true, connection: saved });
}

async function deleteConnection(_req, res, id) {
  const result = await connService.deleteConnection(id);
  return sendJson(res, 200, result);
}

async function testConnection(req, res) {
  const body = await readBody(req);
  const input = body.connectionId ? { connectionId: body.connectionId } : (body.directConfig || body);
  const result = await connService.testDirectOrSavedConnection(input);
  return sendJson(res, 200, result);
}

async function reconnectConnection(req, res) {
  const body = await readBody(req);
  const result = await connService.reconnectConnection(body.connectionId);
  return sendJson(res, 200, result);
}

async function seedData(req, res) {
  const body = await readBody(req);
  if (body.exportCsvOnly) {
    const gen = seedService.generateSyntheticRecords(body.count, body.testRunId);
    return sendJson(res, 200, {
      ok: true,
      testRunId: gen.testRunId,
      count: gen.count,
      csv: seedService.toCsvString(gen.rows),
    });
  }
  const result = await seedService.seedToDatabase(body);
  return sendJson(res, 200, result);
}

async function runBenchmark(req, res) {
  const body = await readBody(req);
  const result = await perfService.runDatabaseBenchmark(body);
  return sendJson(res, 200, result);
}

async function getPerformanceHistory(_req, res) {
  return sendJson(res, 200, { runs: perfService.readPerfHistory() });
}

async function previewCleanup(req, res) {
  const body = await readBody(req);
  const result = await cleanupService.previewCleanup(body);
  return sendJson(res, 200, result);
}

async function executeCleanup(req, res) {
  const body = await readBody(req);
  const result = await cleanupService.executeCleanup(body);
  return sendJson(res, 200, result);
}

async function getCleanupHistory(_req, res) {
  return sendJson(res, 200, { history: cleanupService.readCleanupHistory() });
}

module.exports = {
  listConnections,
  saveConnection,
  deleteConnection,
  testConnection,
  reconnectConnection,
  seedData,
  runBenchmark,
  getPerformanceHistory,
  previewCleanup,
  executeCleanup,
  getCleanupHistory,
};
