'use strict';

const { sendJson } = require('../utils/http.util');
const { getActiveStatus } = require('../services/test-runner.service');
const configController = require('../controllers/config.controller');
const usersController = require('../controllers/users.controller');
const dbController = require('../controllers/database.controller');
const testRunnerController = require('../controllers/test-runner.controller');
const reportController = require('../controllers/report.controller');
const { dispatchMultiDbRoute } = require('../modules/database/routes/multi-db.routes');

async function dispatchApiRoute(req, res, pathname) {
  if (pathname.startsWith('/api/multidb/')) {
    return dispatchMultiDbRoute(req, res, pathname);
  }
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, activeRun: getActiveStatus() });
  }
  if (req.method === 'GET' && pathname === '/api/configs') {
    return configController.getConfigs(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/configs/api') {
    return configController.saveApi(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/users/generate') {
    return usersController.generateUsers(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/users/upload') {
    return usersController.uploadUsers(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/db/test') {
    return dbController.testConnection(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/db/seed') {
    return dbController.seedUsers(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/db/cleanup') {
    return dbController.cleanupUsers(req, res);
  }
  if (req.method === 'GET' && pathname === '/api/tests/stream') {
    return testRunnerController.streamLogs(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/tests/run') {
    return testRunnerController.runTest(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/tests/stop') {
    return testRunnerController.stopTest(req, res);
  }
  if (req.method === 'GET' && pathname === '/api/reports') {
    return reportController.listReports(req, res);
  }
  if (req.method === 'GET' && pathname.startsWith('/api/reports/')) {
    return reportController.getReportById(req, res, pathname);
  }
  return false;
}

module.exports = { dispatchApiRoute };
