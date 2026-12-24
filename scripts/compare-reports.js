#!/usr/bin/env node
/**
 * API-Wise & Environment/Run Comparison Tool
 * Reads reports/history/history.json and prints a comparison table across APIs,
 * Local vs UAT environments, and previous vs current test runs.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const historyPath = path.resolve(__dirname, '..', 'reports', 'history', 'history.json');
if (!fs.existsSync(historyPath)) {
  console.log('No test execution history found yet.');
  process.exit(0);
}

const history = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
const runs = (history.runs || []).slice(-20);

if (runs.length === 0) {
  console.log('No runs recorded in reports/history/history.json yet. Run a test first!');
  process.exit(0);
}

console.log('\n=== Kanchi School Performance Run Comparison (Latest 20 Runs) ===\n');
console.table(
  runs.map((r) => ({
    RunID: r.runId,
    Env: r.environment,
    API: r.apiName,
    Type: r.testType,
    Reqs: r.totalRequests,
    'Fail %': r.errorRatePercent,
    RPS: r.rps,
    'Avg (ms)': r.avgMs,
    'P95 (ms)': r.p95Ms,
    Result: r.finalResult,
  }))
);
