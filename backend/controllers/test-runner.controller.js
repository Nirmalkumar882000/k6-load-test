'use strict';

const { sendJson, readBody } = require('../utils/http.util');
const testRunnerService = require('../services/test-runner.service');

function streamLogs(req, res) {
  return testRunnerService.registerSseClient(req, res);
}

async function runTest(req, res) {
  const body = await readBody(req);
  const result = testRunnerService.startK6Run(body);
  return sendJson(res, 202, result);
}

async function stopTest(_req, res) {
  const result = testRunnerService.stopK6Run();
  return sendJson(res, 200, result);
}

module.exports = {
  streamLogs,
  runTest,
  stopTest,
};
