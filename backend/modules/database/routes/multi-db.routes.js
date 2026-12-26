
'use strict';

const ctrl = require('../controllers/multi-db.controller');

async function dispatchMultiDbRoute(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/multidb/connections') {
    return ctrl.listConnections(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/multidb/connections') {
    return ctrl.saveConnection(req, res);
  }
  if (req.method === 'DELETE' && pathname.startsWith('/api/multidb/connections/')) {
    const id = decodeURIComponent(pathname.replace('/api/multidb/connections/', ''));
    return ctrl.deleteConnection(req, res, id);
  }
  if (req.method === 'POST' && pathname === '/api/multidb/test') {
    return ctrl.testConnection(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/multidb/reconnect') {
    return ctrl.reconnectConnection(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/multidb/seed') {
    return ctrl.seedData(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/multidb/benchmark') {
    return ctrl.runBenchmark(req, res);
  }
  if (req.method === 'GET' && pathname === '/api/multidb/benchmark/history') {
    return ctrl.getPerformanceHistory(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/multidb/cleanup/preview') {
    return ctrl.previewCleanup(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/multidb/cleanup/execute') {
    return ctrl.executeCleanup(req, res);
  }
  if (req.method === 'GET' && pathname === '/api/multidb/cleanup/history') {
    return ctrl.getCleanupHistory(req, res);
  }
  return false;
}

module.exports = { dispatchMultiDbRoute };
