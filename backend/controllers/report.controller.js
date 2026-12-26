'use strict';

const { sendJson } = require('../utils/http.util');
const reportService = require('../services/report.service');

async function listReports(_req, res) {
  return sendJson(res, 200, reportService.listReports());
}

async function getReportById(_req, res, pathname) {
  const runId = decodeURIComponent(pathname.replace('/api/reports/', ''));
  const report = reportService.getReportById(runId);
  if (!report) return sendJson(res, 404, { error: 'Report not found' });
  return sendJson(res, 200, report);
}

module.exports = {
  listReports,
  getReportById,
};
