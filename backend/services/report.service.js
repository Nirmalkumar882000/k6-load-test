'use strict';

const path = require('path');
const { safeReadJson } = require('../utils/http.util');

const ROOT_DIR = path.resolve(__dirname, '..', '..', 'load-testing');

function enrichReportWithFastSlow(report) {
  if (!report) return null;
  const expectedAvg = (report.thresholds && report.thresholds.api && report.thresholds.api.avgMs) || 500;
  const expectedP95 = (report.thresholds && report.thresholds.api && report.thresholds.api.p95Ms) || 1000;
  const actualAvg = report.responseTime ? report.responseTime.avgMs : 0;
  const actualP95 = report.responseTime ? report.responseTime.p95Ms : 0;
  const hasSuccess = !report.throughput || report.throughput.totalRequests === 0 || report.throughput.successfulRequests > 0;
  const isFast = hasSuccess && actualAvg <= expectedAvg && actualP95 <= expectedP95;

  report.fastSlowAnalysis = [
    {
      apiName: report.testInfo ? report.testInfo.apiName : 'API',
      method: report.testInfo ? report.testInfo.httpMethod : 'GET',
      endpoint: report.testInfo ? report.testInfo.endpoint : '/',
      expectedAvgMs: expectedAvg,
      actualAvgMs: actualAvg,
      p50Ms: report.responseTime ? report.responseTime.p50Ms : 0,
      p95Ms: actualP95,
      p99Ms: report.responseTime ? report.responseTime.p99Ms : 0,
      expectedP95Ms: expectedP95,
      speedStatus: hasSuccess ? (isFast ? 'FAST' : 'SLOW') : 'FAIL',
      slaVerdict: isFast && (report.throughput ? report.throughput.errorRatePercent <= 1 : true) ? 'PASS' : 'FAIL',
      deltaAvgMs: Number((actualAvg - expectedAvg).toFixed(2)),
    },
  ];
  return report;
}

function listReports() {
  const history = safeReadJson(path.join(ROOT_DIR, 'reports', 'history', 'history.json')) || { runs: [] };
  return { runs: (history.runs || []).slice().reverse() };
}

function getReportById(runId) {
  // Newer runs: the history entry stores the JSON path (reports/<testType>/<apiName>/<runId>.json).
  const history = safeReadJson(path.join(ROOT_DIR, 'reports', 'history', 'history.json')) || { runs: [] };
  const entry = (history.runs || []).find((r) => r.runId === runId);
  const candidates = [];
  if (entry && entry.jsonReport) {
    candidates.push(path.isAbsolute(entry.jsonReport) ? entry.jsonReport : path.join(ROOT_DIR, entry.jsonReport));
  }
  // Older runs were written flat to reports/json/<runId>.json (plain run IDs only, no path parts).
  if (/^[\w.-]+$/.test(runId)) {
    candidates.push(path.join(ROOT_DIR, 'reports', 'json', `${runId}.json`));
  }

  for (const jsonPath of candidates) {
    const report = safeReadJson(jsonPath);
    if (report) return enrichReportWithFastSlow(report);
  }
  return null;
}

module.exports = {
  listReports,
  getReportById,
};
