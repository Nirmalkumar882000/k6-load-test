'use strict';

const ctrl = require('./ratelimit.controller');

async function dispatchRateLimitRoute(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/ratelimit/endpoints') {
    return ctrl.listEndpoints(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/ratelimit/endpoints') {
    return ctrl.upsertEndpoint(req, res);
  }
  if (req.method === 'DELETE' && pathname.startsWith('/api/ratelimit/endpoints/')) {
    const key = decodeURIComponent(pathname.replace('/api/ratelimit/endpoints/', ''));
    return ctrl.deleteEndpoint(req, res, key);
  }
  if (req.method === 'GET' && pathname === '/api/ratelimit/live') {
    return ctrl.getLiveSnapshot(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/ratelimit/probe') {
    return ctrl.probeEndpoint(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/ratelimit/acquire') {
    return ctrl.acquireSlot(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/ratelimit/feedback') {
    return ctrl.recordFeedback(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/ratelimit/reset') {
    return ctrl.resetEndpoint(req, res);
  }
  return false;
}

module.exports = { dispatchRateLimitRoute };
