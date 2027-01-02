'use strict';

const { sendJson, readBody: parseJsonBody } = require('../../utils/http.util');
const workerService = require('./worker.service');
const orchestrator = require('./orchestrator.service');

function extractBearer(req) {
  const h = req.headers['authorization'] || req.headers['Authorization'] || '';
  return String(h).replace(/^Bearer\s+/i, '').trim();
}

async function listWorkers(req, res) {
  return sendJson(res, 200, { workers: workerService.listWorkers() });
}

async function registerWorker(req, res) {
  const body = await parseJsonBody(req);
  if (!body.workerName && !body.workerId) {
    return sendJson(res, 400, { error: 'workerName or workerId is required' });
  }
  const worker = workerService.registerOrUpdateWorker(body);
  return sendJson(res, 200, { ok: true, worker });
}

async function updateWorker(req, res, workerId) {
  const body = await parseJsonBody(req);
  const existing = workerService.getWorkerById(workerId);
  if (!existing) return sendJson(res, 404, { error: 'Worker not found' });
  const worker = workerService.registerOrUpdateWorker(Object.assign({}, existing, body, { workerId }));
  return sendJson(res, 200, { ok: true, worker });
}

async function heartbeat(req, res) {
  const body = await parseJsonBody(req);
  const token = extractBearer(req) || body.workerToken;
  const auth = workerService.authenticateWorker(body.workerId, token);
  if (!auth) {
    return sendJson(res, 401, { error: 'Unauthorized worker heartbeat' });
  }
  const updated = workerService.recordHeartbeat(body.workerId, body);
  return sendJson(res, 200, { ok: true, worker: updated });
}

async function toggleWorker(req, res, workerId) {
  const body = await parseJsonBody(req);
  const updated = workerService.setWorkerEnabled(workerId, body.enabled);
  if (!updated) return sendJson(res, 404, { error: 'Worker not found' });
  return sendJson(res, 200, { ok: true, worker: updated });
}

async function deleteWorker(req, res, workerId) {
  const removed = workerService.removeWorker(workerId);
  if (!removed) return sendJson(res, 404, { error: 'Worker not found' });
  return sendJson(res, 200, { ok: true });
}

async function healthCheckWorker(req, res, workerId) {
  try {
    const worker = await workerService.checkWorkerHealth(workerId);
    return sendJson(res, 200, { ok: true, worker });
  } catch (err) {
    return sendJson(res, 502, { ok: false, error: err.message });
  }
}

async function startLocalWorkers(req, res) {
  return sendJson(res, 200, workerService.startLocalWorkers());
}

async function stopLocalWorkers(req, res) {
  return sendJson(res, 200, workerService.stopLocalWorkers());
}

async function startRun(req, res) {
  try {
    const body = await parseJsonBody(req);
    const run = await orchestrator.startDistributedRun(body);
    return sendJson(res, 200, { ok: true, run });
  } catch (err) {
    return sendJson(res, 400, { ok: false, error: err.message });
  }
}

async function stopRun(req, res, runId) {
  try {
    const run = await orchestrator.stopDistributedRun(runId);
    return sendJson(res, 200, { ok: true, run });
  } catch (err) {
    return sendJson(res, 404, { ok: false, error: err.message });
  }
}

async function listRuns(req, res) {
  return sendJson(res, 200, { runs: orchestrator.listRuns(), events: orchestrator.listEvents() });
}

async function getRun(req, res, runId) {
  const run = orchestrator.getRun(runId);
  if (!run) return sendJson(res, 404, { error: 'Distributed run not found' });
  return sendJson(res, 200, { run, events: orchestrator.listEvents(runId) });
}

async function postMetrics(req, res, runId) {
  const body = await parseJsonBody(req);
  const token = extractBearer(req) || body.executionToken;
  const verified = workerService.verifyExecutionToken(token, runId, body.workerId);
  if (!verified) {
    return sendJson(res, 401, { error: 'Invalid or expired execution token' });
  }
  const run = orchestrator.ingestWorkerMetrics(runId, body.workerId, body.metrics || {});
  if (!run) return sendJson(res, 404, { error: 'Run or worker assignment not found' });
  return sendJson(res, 200, { ok: true });
}

async function postComplete(req, res, runId) {
  const body = await parseJsonBody(req);
  const token = extractBearer(req) || body.executionToken;
  const verified = workerService.verifyExecutionToken(token, runId, body.workerId);
  if (!verified) {
    return sendJson(res, 401, { error: 'Invalid or expired execution token' });
  }
  const run = orchestrator.completeWorkerRun(runId, body.workerId, body);
  if (!run) return sendJson(res, 404, { error: 'Run or worker assignment not found' });
  return sendJson(res, 200, { ok: true, status: run.status });
}

function streamUpdates(req, res) {
  orchestrator.registerSseClient(req, res);
  return true;
}

module.exports = {
  listWorkers,
  registerWorker,
  updateWorker,
  heartbeat,
  toggleWorker,
  deleteWorker,
  healthCheckWorker,
  startLocalWorkers,
  stopLocalWorkers,
  startRun,
  stopRun,
  listRuns,
  getRun,
  postMetrics,
  postComplete,
  streamUpdates,
};
