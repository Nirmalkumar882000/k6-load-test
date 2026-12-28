'use strict';

const { sendJson, readBody } = require('../../utils/http.util');
const { RateLimitStore } = require('./ratelimit.store');
const { DynamicRateLimitScheduler } = require('./scheduler.service');

const store = new RateLimitStore();
const scheduler = new DynamicRateLimitScheduler(store);

async function listEndpoints(_req, res) {
  return sendJson(res, 200, scheduler.getLiveSnapshot());
}

async function getLiveSnapshot(_req, res) {
  return sendJson(res, 200, scheduler.getLiveSnapshot());
}

async function upsertEndpoint(req, res) {
  const body = await readBody(req);
  if (!body.url) {
    return sendJson(res, 400, { error: 'Endpoint url is required' });
  }
  const saved = store.upsert(body);
  return sendJson(res, 200, { ok: true, endpoint: saved });
}

async function deleteEndpoint(_req, res, key) {
  const removed = store.remove(key);
  return sendJson(res, 200, { ok: removed, key });
}

async function probeEndpoint(req, res) {
  const body = await readBody(req);
  if (!body.url) {
    return sendJson(res, 400, { error: 'Endpoint url is required' });
  }
  const result = await scheduler.probeEndpoint({
    url: body.url,
    method: body.method || 'GET',
    headers: body.headers || {},
  });
  return sendJson(res, 200, result);
}

async function acquireSlot(req, res) {
  const body = await readBody(req);
  if (!body.url) {
    return sendJson(res, 400, { error: 'Endpoint url is required' });
  }
  const decision = scheduler.acquireSlot(body);
  return sendJson(res, 200, decision);
}

async function recordFeedback(req, res) {
  const body = await readBody(req);
  if (!body.url) {
    return sendJson(res, 400, { error: 'Endpoint url is required' });
  }
  const updated = scheduler.recordFeedback(body);
  return sendJson(res, 200, { ok: true, endpoint: updated });
}

async function resetEndpoint(req, res) {
  const body = await readBody(req);
  if (!body.key) {
    return sendJson(res, 400, { error: 'Endpoint key is required' });
  }
  const reset = store.resetStats(body.key);
  return sendJson(res, 200, { ok: Boolean(reset), endpoint: reset });
}

module.exports = {
  listEndpoints,
  getLiveSnapshot,
  upsertEndpoint,
  deleteEndpoint,
  probeEndpoint,
  acquireSlot,
  recordFeedback,
  resetEndpoint,
  scheduler,
  store,
};
