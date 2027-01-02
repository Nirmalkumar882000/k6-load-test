'use strict';

const { sendJson } = require('../utils/http.util');
const { getActiveStatus } = require('../services/test-runner.service');
const configController = require('../controllers/config.controller');
const usersController = require('../controllers/users.controller');
const dbController = require('../controllers/database.controller');
const testRunnerController = require('../controllers/test-runner.controller');
const reportController = require('../controllers/report.controller');
const fleetmateTokensController = require('../controllers/fleetmate-tokens.controller');
const { dispatchMultiDbRoute } = require('../modules/database/routes/multi-db.routes');
const { dispatchRateLimitRoute } = require('../modules/ratelimit/ratelimit.routes');
const { dispatchDistributedRoute } = require('../modules/distributed/distributed.routes');
const reportFiles = require('../services/report-files.service');
const fs = require('fs');
const path = require('path');

async function dispatchApiRoute(req, res, pathname) {
  if (pathname.startsWith('/api/multidb/')) {
    return dispatchMultiDbRoute(req, res, pathname);
  }
  if (pathname.startsWith('/api/ratelimit/')) {
    return dispatchRateLimitRoute(req, res, pathname);
  }
  if (pathname.startsWith('/api/distributed/')) {
    return dispatchDistributedRoute(req, res, pathname);
  }
  if (req.method === 'GET' && pathname === '/api/auth-profiles') {
    return sendJson(res, 200, { profiles: require('../services/auth-profile.service').listProfiles() });
  }
  if (req.method === 'POST' && pathname === '/api/auth-profiles') {
    const { readBody } = require('../utils/http.util');
    try {
      const body = await readBody(req);
      const result = require('../services/auth-profile.service').saveProfile(body);
      return sendJson(res, result.ok ? 200 : 400, result);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }
  if (req.method === 'GET' && pathname === '/api/auth-profiles/fetch-spec') {
    const target = new URL(req.url, 'http://localhost').searchParams.get('url');
    const result = await require('../services/auth-profile.service').fetchSpec(target);
    return sendJson(res, result.ok ? 200 : 400, result);
  }
  if (req.method === 'DELETE' && pathname === '/api/auth-profiles') {
    const id = new URL(req.url, 'http://localhost').searchParams.get('id');
    const result = require('../services/auth-profile.service').deleteProfile(id);
    return sendJson(res, result.ok ? 200 : 400, result);
  }
  if (req.method === 'GET' && pathname === '/api/fleetmate/tokens/status') {
    return fleetmateTokensController.status(req, res);
  }
  if (req.method === 'POST' && pathname === '/api/fleetmate/tokens/ensure') {
    return fleetmateTokensController.ensure(req, res);
  }
  if (req.method === 'GET' && pathname === '/api/report-files') {
    return sendJson(res, 200, reportFiles.listReportTree());
  }
  if (req.method === 'DELETE' && pathname === '/api/report-files/folder') {
    const rel = new URL(req.url, 'http://localhost').searchParams.get('path');
    const result = reportFiles.deleteFolder(rel);
    return sendJson(res, result.ok ? 200 : 400, result);
  }
  if (req.method === 'DELETE' && pathname === '/api/report-files') {
    const rel = new URL(req.url, 'http://localhost').searchParams.get('path');
    const only = new URL(req.url, 'http://localhost').searchParams.get('only') === '1';
    const result = reportFiles.deleteRun(rel, only);
    return sendJson(res, result.ok ? 200 : 404, result);
  }
  if (req.method === 'GET' && pathname === '/api/report-files/file') {
    const rel = new URL(req.url, 'http://localhost').searchParams.get('path');
    const full = reportFiles.resolveReportFile(rel);
    if (!full) return sendJson(res, 404, { error: 'Report file not found' });
    const download = new URL(req.url, 'http://localhost').searchParams.get('download') === '1';
    // CSV/JSON open as plain text when viewed in the browser, so they display instead of downloading.
    const viewType = !download && /\.(csv|json)$/i.test(full) ? 'text/plain; charset=utf-8' : reportFiles.contentTypeFor(full);
    res.writeHead(200, {
      'Content-Type': viewType,
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${path.basename(full)}"`,
      'X-Content-Type-Options': 'nosniff',
    });
    fs.createReadStream(full).pipe(res);
    return true;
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
