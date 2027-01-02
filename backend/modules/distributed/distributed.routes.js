'use strict';

const ctrl = require('./distributed.controller');

async function dispatchDistributedRoute(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/distributed/stream') {
    return ctrl.streamUpdates(req, res);
  }
  if (req.method === 'GET' && pathname === '/api/distributed/workers') {
    return ctrl.listWorkers(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/distributed/workers') {
    return ctrl.registerWorker(req, res);
  }
  if (req.method === 'PUT' && /^\/api\/distributed\/workers\/[^/]+$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.updateWorker(req, res, id);
  }
  if (req.method === 'POST' && pathname === '/api/distributed/workers/heartbeat') {
    return ctrl.heartbeat(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/distributed/workers/start-local') {
    return ctrl.startLocalWorkers(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/distributed/workers/stop-local') {
    return ctrl.stopLocalWorkers(req, res);
  }
  if (req.method === 'POST' && /^\/api\/distributed\/workers\/[^/]+\/toggle$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.toggleWorker(req, res, id);
  }
  if (req.method === 'POST' && /^\/api\/distributed\/workers\/[^/]+\/health$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.healthCheckWorker(req, res, id);
  }
  if (req.method === 'DELETE' && /^\/api\/distributed\/workers\/[^/]+$/.test(pathname)) {
    const id = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.deleteWorker(req, res, id);
  }
  if (req.method === 'GET' && pathname === '/api/distributed/runs') {
    return ctrl.listRuns(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/distributed/runs') {
    return ctrl.startRun(req, res);
  }
  if (req.method === 'GET' && /^\/api\/distributed\/runs\/[^/]+$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.getRun(req, res, runId);
  }
  if (req.method === 'POST' && /^\/api\/distributed\/runs\/[^/]+\/stop$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.stopRun(req, res, runId);
  }
  if (req.method === 'POST' && /^\/api\/distributed\/runs\/[^/]+\/metrics$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.postMetrics(req, res, runId);
  }
  if (req.method === 'POST' && /^\/api\/distributed\/runs\/[^/]+\/complete$/.test(pathname)) {
    const runId = decodeURIComponent(pathname.split('/')[4]);
    return ctrl.postComplete(req, res, runId);
  }
  return false;
}

module.exports = { dispatchDistributedRoute };
