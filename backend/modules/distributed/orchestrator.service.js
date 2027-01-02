'use strict';

const fs = require('fs');
const path = require('path');
const { ROOT_DIR, readState, writeState, appendEvent } = require('./storage.service');
const workerService = require('./worker.service');
const { partitionCsvForWorkers } = require('./partitioner.service');
const { safeReadJson } = require('../../utils/http.util');

const sseClients = new Set();

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch (_) {}
  }
}

function registerSseClient(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
}

function attachSegments(assignments) {
  const total = assignments.reduce((s, a) => s + a.assignedVUs, 0) || 1;
  let cursor = 0;
  return assignments.map((a, idx) => {
    const start = Number((cursor / total).toFixed(4));
    cursor += a.assignedVUs;
    const end = idx === assignments.length - 1 ? 1 : Number((cursor / total).toFixed(4));
    return Object.assign({}, a, {
      segmentStart: start,
      segmentEnd: end,
      segmentSpec: `${start}:${end}`,
    });
  });
}

function computeWorkerAssignments(workers, totalVUs, customAllocations = null, allocationMode = 'equal') {
  if (!Array.isArray(workers) || workers.length === 0) {
    throw new Error('Select at least one online, enabled worker.');
  }

  let list;
  if (allocationMode === 'custom' || (customAllocations && typeof customAllocations === 'object' && Object.keys(customAllocations).length > 0)) {
    list = workers
      .map((w) => ({
        workerId: w.workerId,
        workerName: w.workerName,
        publicIp: w.publicIp,
        verifiedEgressIp: w.verifiedEgressIp || null,
        agentUrl: w.agentUrl,
        maxSupportedVUs: w.maxSupportedVUs,
        assignedVUs: Math.max(0, parseInt((customAllocations || {})[w.workerId] || 0, 10)),
      }))
      .filter((a) => a.assignedVUs > 0);
    if (list.length === 0) throw new Error('Custom VU allocation resulted in 0 assigned VUs.');
  } else if (allocationMode === 'capacity') {
    const totalCap = workers.reduce((s, w) => s + Math.max(1, Number(w.maxSupportedVUs || 100)), 0);
    let remaining = totalVUs;
    list = workers
      .map((w, idx) => {
        const cap = Math.max(1, Number(w.maxSupportedVUs || 100));
        const vus = idx === workers.length - 1 ? remaining : Math.round((totalVUs * cap) / totalCap);
        remaining -= vus;
        return {
          workerId: w.workerId,
          workerName: w.workerName,
          publicIp: w.publicIp,
          verifiedEgressIp: w.verifiedEgressIp || null,
          agentUrl: w.agentUrl,
          maxSupportedVUs: w.maxSupportedVUs,
          assignedVUs: Math.max(0, vus),
        };
      })
      .filter((a) => a.assignedVUs > 0);
  } else {
    const base = Math.floor(totalVUs / workers.length);
    const rem = totalVUs % workers.length;
    list = workers
      .map((w, idx) => ({
        workerId: w.workerId,
        workerName: w.workerName,
        publicIp: w.publicIp,
        verifiedEgressIp: w.verifiedEgressIp || null,
        agentUrl: w.agentUrl,
        maxSupportedVUs: w.maxSupportedVUs,
        assignedVUs: base + (idx < rem ? 1 : 0),
      }))
      .filter((a) => a.assignedVUs > 0);
  }

  return attachSegments(list);
}

async function postJson(url, body, headers = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function calcPercentile(sorted, p) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

function aggregateRunMetrics(run) {
  const workerList = Object.values(run.workerStates || {});
  let activeWorkers = 0;
  let failedWorkers = 0;
  let incompleteSegments = 0;
  let actualActiveVUs = 0;
  let totalRequests = 0;
  let successfulRequests = 0;
  let failedRequests = 0;
  let http429 = 0;
  let http500 = 0;
  let http502 = 0;
  let http503 = 0;
  let http504 = 0;
  let rps = 0;
  let weightedAvgSum = 0;
  let p90Fallback = 0;
  let p95Fallback = 0;
  let p99Fallback = 0;
  const globalSamples = [];
  const verifiedIps = new Set();

  for (const ws of workerList) {
    if (ws.status === 'RUNNING' || ws.status === 'READY' || ws.status === 'COMPLETED') activeWorkers += 1;
    if (ws.status === 'FAILED' || ws.status === 'DISCONNECTED' || ws.status === 'INCOMPLETE') {
      failedWorkers += 1;
      incompleteSegments += 1;
    }
    const egress = ws.verifiedEgressIp || ws.publicIp;
    if (egress) verifiedIps.add(egress);

    actualActiveVUs += Number(ws.activeVUs || 0);
    const reqs = Number(ws.totalRequests || 0);
    totalRequests += reqs;
    successfulRequests += Number(ws.successfulRequests || 0);
    failedRequests += Number(ws.failedRequests || 0);
    http429 += Number(ws.http429 || 0);
    http500 += Number(ws.http500 || 0);
    http502 += Number(ws.http502 || 0);
    http503 += Number(ws.http503 || 0);
    http504 += Number(ws.http504 || 0);
    rps += Number(ws.rps || 0);
    weightedAvgSum += Number(ws.avgMs || 0) * reqs;
    p90Fallback = Math.max(p90Fallback, Number(ws.p90Ms || 0));
    p95Fallback = Math.max(p95Fallback, Number(ws.p95Ms || 0));
    p99Fallback = Math.max(p99Fallback, Number(ws.p99Ms || 0));
    if (Array.isArray(ws.durationsSample) && ws.durationsSample.length > 0) {
      for (const d of ws.durationsSample) globalSamples.push(Number(d) || 0);
    }
  }

  globalSamples.sort((a, b) => a - b);
  const p90Ms = globalSamples.length ? calcPercentile(globalSamples, 0.90) : p90Fallback;
  const p95Ms = globalSamples.length ? calcPercentile(globalSamples, 0.95) : p95Fallback;
  const p99Ms = globalSamples.length ? calcPercentile(globalSamples, 0.99) : p99Fallback;

  const avgMs = totalRequests > 0 ? Number((weightedAvgSum / totalRequests).toFixed(2)) : 0;
  const errorRatePercent = totalRequests > 0 ? Number(((failedRequests * 100) / totalRequests).toFixed(2)) : 0;
  const successRatePercent = totalRequests > 0 ? Number((100 - errorRatePercent).toFixed(2)) : 0;
  const uniqueVerifiedIps = verifiedIps.size;

  return {
    totalWorkers: workerList.length,
    activeWorkers,
    failedWorkers,
    incompleteSegments,
    uniqueVerifiedIps,
    sharedNatDetected: workerList.length > 1 && uniqueVerifiedIps < workerList.length,
    configuredVUs: run.configuredVUs,
    actualActiveVUs,
    totalRequests,
    successfulRequests,
    failedRequests,
    http429,
    http500,
    http502,
    http503,
    http504,
    avgMs,
    p90Ms: Number(p90Ms.toFixed(2)),
    p95Ms: Number(p95Ms.toFixed(2)),
    p99Ms: Number(p99Ms.toFixed(2)),
    rps: Number(rps.toFixed(2)),
    successRatePercent,
    errorRatePercent,
  };
}

function persistAggregatedSlaReport(run) {
  const agg = aggregateRunMetrics(run);
  const maxAvg = Number(run.sla?.maxAvgMs || 500);
  const maxP95 = Number(run.sla?.maxP95Ms || 1000);
  const maxErr = Number(run.sla?.maxErrorPct ?? 1);
  const slaPass =
    agg.failedWorkers === 0 &&
    agg.incompleteSegments === 0 &&
    agg.avgMs <= maxAvg &&
    agg.p95Ms <= maxP95 &&
    agg.errorRatePercent <= maxErr &&
    agg.totalRequests > 0;
  const verdict = slaPass ? 'PASS' : 'FAIL';
  const startedMs = run.startedAt ? new Date(run.startedAt).getTime() : Date.now();
  const endedMs = run.endedAt ? new Date(run.endedAt).getTime() : Date.now();
  const durationSec = Math.max(1, Number(((endedMs - startedMs) / 1000).toFixed(1)));
  const workerList = Object.values(run.workerStates || {});
  const verdictReasons = [];
  if (agg.errorRatePercent > maxErr) verdictReasons.push(`Error Rate FAIL: Expected <= ${maxErr}%, Received ${agg.errorRatePercent}%`);
  if (agg.avgMs > maxAvg) verdictReasons.push(`Avg Latency FAIL: Expected <= ${maxAvg} ms, Received ${agg.avgMs} ms`);
  if (agg.p95Ms > maxP95) verdictReasons.push(`P95 Latency FAIL: Expected <= ${maxP95} ms, Received ${agg.p95Ms} ms`);
  if (agg.failedWorkers > 0) verdictReasons.push(`Worker Failure: ${agg.failedWorkers} worker(s) failed (${agg.incompleteSegments} incomplete segment(s))`);
  if (verdictReasons.length === 0) {
    verdictReasons.push(
      `All distributed SLA targets met across ${workerList.length} worker(s) (${agg.uniqueVerifiedIps} unique verified IP(s)).`
    );
  }

  const report = {
    runId: run.runId,
    distributed: true,
    channel: run.channel || 'website',
    environment: run.environment,
    apiName: `Distributed: ${run.httpMethod} ${run.targetUrl}`,
    testType: run.testScenario,
    executedAt: run.startedAt || run.createdAt,
    endedAt: run.endedAt || new Date().toISOString(),
    finalResult: verdict,
    testInfo: {
      runId: run.runId,
      environment: run.environment,
      channel: run.channel || 'website',
      testType: `distributed-${run.testScenario}`,
      apiName: `Distributed: ${run.httpMethod} ${run.targetUrl}`,
      startTime: run.startedAt || run.createdAt,
      endTime: run.endedAt || new Date().toISOString(),
      durationSec,
    },
    verdict: {
      finalResult: verdict,
      reasons: verdictReasons,
    },
    targets: {
      vus: agg.configuredVUs,
      rps: 0,
      avgMs: maxAvg,
      p95Ms: maxP95,
      p99Ms: 2000,
      errorRatePercent: maxErr,
    },
    throughput: {
      totalRequests: agg.totalRequests,
      successfulRequests: agg.successfulRequests,
      failedRequests: agg.failedRequests,
      errorRatePercent: agg.errorRatePercent,
      successRatePercent: agg.successRatePercent,
      rps: agg.rps,
      successfulRps: Number((agg.successfulRequests / Math.max(1, durationSec)).toFixed(2)),
    },
    concurrency: {
      configuredVUs: agg.configuredVUs,
      peakActiveVUs: agg.actualActiveVUs || agg.configuredVUs,
      avgActiveVUs: agg.configuredVUs,
      peakConcurrentRequests: agg.configuredVUs,
    },
    responseTime: {
      avgMs: agg.avgMs,
      minMs: 0,
      maxMs: agg.p99Ms,
      p50Ms: agg.avgMs,
      p90Ms: agg.p90Ms,
      p95Ms: agg.p95Ms,
      p99Ms: agg.p99Ms,
    },
    database: { status: 'NOT COLLECTED', reason: 'Use Databases & Test Data for dedicated DB pool benchmarking.' },
    infrastructure: { status: 'NOT COLLECTED', reason: 'Per-worker CPU & RAM captured in Worker Breakdown below.' },
    distributedSummary: agg,
    workerBreakdown: workerList,
    summary: {
      totalRequests: agg.totalRequests,
      successfulRequests: agg.successfulRequests,
      failedRequests: agg.failedRequests,
      errorRatePercent: agg.errorRatePercent,
      successRatePercent: agg.successRatePercent,
      rps: agg.rps,
      peakVUs: agg.actualActiveVUs || agg.configuredVUs,
      configuredVUs: agg.configuredVUs,
      avgMs: agg.avgMs,
      p90Ms: agg.p90Ms,
      p95Ms: agg.p95Ms,
      p99Ms: agg.p99Ms,
    },
    statusCodes: {
      200: agg.successfulRequests,
      429: agg.http429,
      500: agg.http500,
      502: agg.http502,
      503: agg.http503,
      504: agg.http504,
    },
    rateLimitAnalysis: {
      strategy: run.rateLimitStrategy,
      total429: agg.http429,
      uniqueVerifiedIps: agg.uniqueVerifiedIps,
      perIpBreakdown: workerList.map((w) => ({
        workerId: w.workerId,
        workerName: w.workerName,
        publicIp: w.publicIp,
        verifiedEgressIp: w.verifiedEgressIp || w.publicIp,
        requests: w.totalRequests || 0,
        http429: w.http429 || 0,
        rps: w.rps || 0,
      })),
    },
  };

  const outDir = path.join(ROOT_DIR, 'load-testing', 'reports', 'distributed');
  fs.mkdirSync(outDir, { recursive: true });

  // Group hits by actual source IP (verifiedEgressIp || publicIp)
  const ipMap = new Map();
  for (const w of workerList) {
    const ip = w.verifiedEgressIp || w.publicIp || 'unknown';
    const cur = ipMap.get(ip) || {
      ip,
      workers: [],
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      http429: 0,
      http5xx: 0,
      rps: 0,
      weightedAvgSum: 0,
      p95Ms: 0,
    };
    cur.workers.push(w.workerName);
    const reqs = Number(w.totalRequests || 0);
    cur.totalRequests += reqs;
    cur.successfulRequests += Number(w.successfulRequests || 0);
    cur.failedRequests += Number(w.failedRequests || 0);
    cur.http429 += Number(w.http429 || 0);
    cur.http5xx += Number(w.http500 || 0) + Number(w.http502 || 0) + Number(w.http503 || 0) + Number(w.http504 || 0);
    cur.rps = Number((cur.rps + Number(w.rps || 0)).toFixed(2));
    cur.weightedAvgSum += Number(w.avgMs || 0) * reqs;
    cur.p95Ms = Math.max(cur.p95Ms, Number(w.p95Ms || 0));
    ipMap.set(ip, cur);
  }
  const ipHitSummary = [...ipMap.values()].map((entry) => ({
    ip: entry.ip,
    workers: entry.workers,
    workerCount: entry.workers.length,
    totalRequests: entry.totalRequests,
    successfulRequests: entry.successfulRequests,
    failedRequests: entry.failedRequests,
    http429: entry.http429,
    http5xx: entry.http5xx,
    rps: entry.rps,
    avgMs: entry.totalRequests ? Number((entry.weightedAvgSum / entry.totalRequests).toFixed(2)) : 0,
    p95Ms: Number(entry.p95Ms.toFixed(2)),
  }));
  report.ipHitSummary = ipHitSummary;

  const jsonFile = path.join(outDir, `${run.runId}.json`);
  const csvFile = path.join(outDir, `${run.runId}.csv`);
  const htmlFile = path.join(outDir, `${run.runId}.html`);
  fs.writeFileSync(jsonFile, JSON.stringify(report, null, 2), 'utf8');

  const csvLines = [
    'Section,Worker,Source_IP,Target_API,VUs,Requests,Success,Failed,HTTP_429,HTTP_5xx,Avg_ms,P95_ms,RPS,Status',
    ...ipHitSummary.map((ipRow) =>
      ['IP_SUMMARY', `${ipRow.workerCount} worker(s)`, ipRow.ip, report.apiName, '-', ipRow.totalRequests, ipRow.successfulRequests, ipRow.failedRequests, ipRow.http429, ipRow.http5xx, ipRow.avgMs, ipRow.p95Ms, ipRow.rps, 'OK'].join(',')
    ),
    ...workerList.map((w) =>
      ['WORKER', w.workerName, w.verifiedEgressIp || w.publicIp, report.apiName, w.assignedVUs, w.totalRequests, w.successfulRequests, w.failedRequests, w.http429 || 0, (w.http500 || 0) + (w.http502 || 0) + (w.http503 || 0) + (w.http504 || 0), w.avgMs, w.p95Ms, w.rps, w.status].join(',')
    ),
  ];
  fs.writeFileSync(csvFile, csvLines.join('\n') + '\n', 'utf8');

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${run.runId}</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a}table{width:100%;border-collapse:collapse;margin:16px 0;font-size:13px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}th{background:#f1f5f9}</style></head><body><h1>Distributed Multi-IP Report: ${run.runId}</h1><p><strong>Target:</strong> ${report.apiName} | <strong>Verdict:</strong> ${verdict} | <strong>Verified IPs:</strong> ${agg.uniqueVerifiedIps}</p><h2>Per-IP Hit Summary</h2><table><thead><tr><th>Source IP</th><th>Workers</th><th>Total Requests</th><th>Success</th><th>Failed</th><th>429</th><th>5xx</th><th>Avg / P95</th><th>RPS</th></tr></thead><tbody>${ipHitSummary.map((r) => `<tr><td>${r.ip}</td><td>${r.workers.join(', ')}</td><td>${r.totalRequests}</td><td>${r.successfulRequests}</td><td>${r.failedRequests}</td><td>${r.http429}</td><td>${r.http5xx}</td><td>${r.avgMs} / ${r.p95Ms} ms</td><td>${r.rps}</td></tr>`).join('')}</tbody></table></body></html>`;
  fs.writeFileSync(htmlFile, html, 'utf8');

  const historyPath = path.join(ROOT_DIR, 'load-testing', 'reports', 'history', 'history.json');
  const history = safeReadJson(historyPath) || { runs: [] };
  history.runs = Array.isArray(history.runs) ? history.runs.filter((r) => r.runId !== run.runId) : [];
  history.runs.push({
    runId: run.runId,
    channel: run.channel || 'website',
    executedAt: report.endedAt,
    environment: run.environment,
    apiName: report.apiName,
    testType: `distributed-${run.testScenario}`,
    totalRequests: agg.totalRequests,
    errorRatePercent: agg.errorRatePercent,
    rps: agg.rps,
    avgMs: agg.avgMs,
    p95Ms: agg.p95Ms,
    finalResult: verdict,
    htmlReport: htmlFile,
    csvReport: csvFile,
    jsonReport: jsonFile,
  });
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf8');

  return { report, jsonFile };
}

async function startDistributedRun(payload) {
  const env = String(payload.environment || 'local').toLowerCase();
  if (env === 'production' || env === 'prod') {
    throw new Error('SAFETY BLOCK: Distributed load testing against production is blocked unless explicitly authorized.');
  }

  const targetUrl = String(payload.targetUrl || '').trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    throw new Error('Target API URL must start with http:// or https://');
  }

  const allWorkers = workerService.listWorkers();
  const selectedIds =
    Array.isArray(payload.workerIds) && payload.workerIds.length > 0
      ? payload.workerIds
      : allWorkers.filter((w) => w.enabled && w.status === 'ONLINE').map((w) => w.workerId);

  const selectedWorkers = selectedIds.map((id) => allWorkers.find((w) => w.workerId === id)).filter(Boolean);
  if (selectedWorkers.length === 0) {
    throw new Error('No online, enabled workers selected. Start and register at least one worker agent first.');
  }

  for (const w of selectedWorkers) {
    if (!w.enabled) throw new Error(`Worker "${w.workerName}" is disabled.`);
    if (w.status !== 'ONLINE') throw new Error(`Worker "${w.workerName}" is ${w.status}. Cannot start with unavailable workers.`);
    if (!w.agentUrl) throw new Error(`Worker "${w.workerName}" has no agentUrl configured.`);
  }

  const totalVUs = Math.max(1, parseInt(payload.totalVUs || 10, 10));
  const assignments = computeWorkerAssignments(
    selectedWorkers,
    totalVUs,
    payload.customAllocations,
    payload.allocationMode || 'equal'
  );

  for (const a of assignments) {
    if (a.assignedVUs > a.maxSupportedVUs) {
      throw new Error(`Worker "${a.workerName}" assigned ${a.assignedVUs} VUs, exceeding its maxSupportedVUs (${a.maxSupportedVUs}).`);
    }
  }

  const noDuplicate = payload.noDuplicate !== false;
  const { partitions } = partitionCsvForWorkers(assignments, { noDuplicate });

  const runId = `dist-${env}-${String(payload.testScenario || 'load')}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const orchestratorUrl = String(payload.orchestratorUrl || `http://127.0.0.1:${process.env.UI_API_PORT || '4000'}`).replace(/\/+$/, '');

  const workerStates = {};
  const executionTokens = {};
  for (const p of partitions) {
    const a = assignments.find((x) => x.workerId === p.workerId);
    executionTokens[p.workerId] = workerService.signExecutionToken(runId, p.workerId);
    workerStates[p.workerId] = {
      workerId: p.workerId,
      workerName: p.workerName,
      publicIp: a.publicIp,
      verifiedEgressIp: a.verifiedEgressIp || null,
      assignedVUs: a.assignedVUs,
      activeVUs: 0,
      segmentSpec: a.segmentSpec,
      csvStartRow: p.startRow,
      csvEndRow: p.endRow,
      csvRowCount: p.rowCount,
      status: 'PREPARING',
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      http429: 0,
      http500: 0,
      http502: 0,
      http503: 0,
      http504: 0,
      avgMs: 0,
      p90Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      durationsSample: [],
      rps: 0,
      cpuUsage: 0,
      ramUsage: 0,
      failureReason: null,
    };
  }

  const runRecord = {
    runId,
    targetUrl,
    httpMethod: String(payload.httpMethod || 'GET').toUpperCase(),
    environment: env,
    channel: payload.channel || 'website',
    testScenario: String(payload.testScenario || 'load'),
    rateLimitStrategy: String(payload.rateLimitStrategy || 'observe'),
    configuredVUs: totalVUs,
    duration: String(payload.duration || '1m'),
    sla: {
      maxAvgMs: Number(payload.maxAvgMs || 500),
      maxP95Ms: Number(payload.maxP95Ms || 1000),
      maxErrorPct: Number(payload.maxErrorPct ?? 1),
    },
    status: 'PREPARING',
    coordinatedStartAt: null,
    startedAt: null,
    endedAt: null,
    createdAt: new Date().toISOString(),
    workerStates,
    summary: null,
  };

  const state = readState();
  state.runs.unshift(runRecord);
  writeState(state);
  appendEvent(runId, null, 'RUN_CREATED', 'INFO', `Prepared ${assignments.length} worker(s) for ${totalVUs} VUs.`);
  broadcast('run_update', runRecord);

  const preparedWorkers = [];
  try {
    await Promise.all(
      partitions.map(async (p) => {
        const a = assignments.find((x) => x.workerId === p.workerId);
        await postJson(`${a.agentUrl}/agent/prepare`, {
          runId,
          workerId: p.workerId,
          executionToken: executionTokens[p.workerId],
          orchestratorUrl,
          vus: a.assignedVUs,
          duration: runRecord.duration,
          testScenario: runRecord.testScenario,
          rateLimitStrategy: runRecord.rateLimitStrategy,
          segmentSpec: a.segmentSpec,
          noDuplicate,
          csvContent: p.csvContent,
          spec: {
            id: runId,
            name: `Distributed ${runRecord.httpMethod} ${targetUrl}`,
            env,
            channel: runRecord.channel,
            testType: runRecord.testScenario,
            execution: { vus: a.assignedVUs, duration: runRecord.duration },
            thresholds: { p95: runRecord.sla.maxP95Ms, p99: 2000, errorRate: runRecord.sla.maxErrorPct },
            steps: [
              {
                id: 'step-1',
                name: 'Distributed Request',
                method: runRecord.httpMethod,
                url: targetUrl,
                headers: payload.headers || { 'Content-Type': 'application/json' },
                payload: payload.body || null,
                expectedStatus: payload.expectedStatus || [200, 201],
                authRequired: Boolean(payload.bearerToken),
                bearerToken: payload.bearerToken || null,
              },
            ],
          },
        });
        preparedWorkers.push(a);
        const s = readState();
        const r = s.runs.find((x) => x.runId === runId);
        if (r && r.workerStates[p.workerId]) {
          r.workerStates[p.workerId].status = 'READY';
          writeState(s);
        }
      })
    );
  } catch (err) {
    await Promise.allSettled(preparedWorkers.map((a) => postJson(`${a.agentUrl}/agent/stop`, { runId }).catch(() => {})));
    const s = readState();
    const r = s.runs.find((x) => x.runId === runId);
    if (r) {
      r.status = 'FAILED';
      r.endedAt = new Date().toISOString();
      writeState(s);
      broadcast('run_update', r);
    }
    appendEvent(runId, null, 'PREPARE_FAILED', 'ERROR', `Aborted before start: ${err.message}`);
    throw err;
  }

  const coordinatedStartAt = Date.now() + 2500;
  try {
    await Promise.all(assignments.map((a) => postJson(`${a.agentUrl}/agent/start`, { runId, coordinatedStartAt })));
  } catch (err) {
    await Promise.allSettled(assignments.map((a) => postJson(`${a.agentUrl}/agent/stop`, { runId }).catch(() => {})));
    const s = readState();
    const r = s.runs.find((x) => x.runId === runId);
    if (r) {
      r.status = 'FAILED';
      r.endedAt = new Date().toISOString();
      writeState(s);
      broadcast('run_update', r);
    }
    appendEvent(runId, null, 'START_FAILED', 'ERROR', `Synchronized start failed: ${err.message}`);
    throw err;
  }

  const s2 = readState();
  const r2 = s2.runs.find((x) => x.runId === runId);
  if (r2) {
    r2.status = 'RUNNING';
    r2.coordinatedStartAt = new Date(coordinatedStartAt).toISOString();
    r2.startedAt = new Date().toISOString();
    for (const k of Object.keys(r2.workerStates)) {
      r2.workerStates[k].status = 'RUNNING';
    }
    r2.summary = aggregateRunMetrics(r2);
    writeState(s2);
    appendEvent(runId, null, 'RUN_STARTED', 'INFO', `Synchronized start scheduled for ${r2.coordinatedStartAt}`);
    broadcast('run_update', r2);
    return r2;
  }
  return runRecord;
}

function ingestWorkerMetrics(runId, workerId, metrics) {
  const state = readState();
  const run = state.runs.find((r) => r.runId === runId);
  if (!run || !run.workerStates[workerId]) return null;

  const ws = run.workerStates[workerId];
  ws.activeVUs = Number(metrics.activeVUs ?? ws.assignedVUs);
  ws.totalRequests = Number(metrics.totalRequests ?? ws.totalRequests);
  ws.successfulRequests = Number(metrics.successfulRequests ?? ws.successfulRequests);
  ws.failedRequests = Number(metrics.failedRequests ?? ws.failedRequests);
  ws.http429 = Number(metrics.http429 ?? ws.http429);
  ws.http500 = Number(metrics.http500 ?? ws.http500);
  ws.http502 = Number(metrics.http502 ?? ws.http502);
  ws.http503 = Number(metrics.http503 ?? ws.http503);
  ws.http504 = Number(metrics.http504 ?? ws.http504);
  ws.avgMs = Number(metrics.avgMs ?? ws.avgMs);
  ws.p90Ms = Number(metrics.p90Ms ?? ws.p90Ms);
  ws.p95Ms = Number(metrics.p95Ms ?? ws.p95Ms);
  ws.p99Ms = Number(metrics.p99Ms ?? ws.p99Ms);
  if (Array.isArray(metrics.durationsSample)) ws.durationsSample = metrics.durationsSample.slice(-400);
  ws.rps = Number(metrics.rps ?? ws.rps);
  ws.cpuUsage = Number(metrics.cpuUsage ?? ws.cpuUsage);
  ws.ramUsage = Number(metrics.ramUsage ?? ws.ramUsage);
  ws.status = 'RUNNING';

  run.summary = aggregateRunMetrics(run);
  writeState(state);
  broadcast('run_update', run);
  return run;
}

function completeWorkerRun(runId, workerId, payload = {}) {
  const state = readState();
  const run = state.runs.find((r) => r.runId === runId);
  if (!run || !run.workerStates[workerId]) return null;

  const ws = run.workerStates[workerId];
  if (payload.metrics) {
    Object.assign(ws, {
      activeVUs: 0,
      totalRequests: Number(payload.metrics.totalRequests ?? ws.totalRequests),
      successfulRequests: Number(payload.metrics.successfulRequests ?? ws.successfulRequests),
      failedRequests: Number(payload.metrics.failedRequests ?? ws.failedRequests),
      http429: Number(payload.metrics.http429 ?? ws.http429),
      http500: Number(payload.metrics.http500 ?? ws.http500),
      http502: Number(payload.metrics.http502 ?? ws.http502),
      http503: Number(payload.metrics.http503 ?? ws.http503),
      http504: Number(payload.metrics.http504 ?? ws.http504),
      avgMs: Number(payload.metrics.avgMs ?? ws.avgMs),
      p90Ms: Number(payload.metrics.p90Ms ?? ws.p90Ms),
      p95Ms: Number(payload.metrics.p95Ms ?? ws.p95Ms),
      p99Ms: Number(payload.metrics.p99Ms ?? ws.p99Ms),
      durationsSample: Array.isArray(payload.metrics.durationsSample) ? payload.metrics.durationsSample.slice(-400) : ws.durationsSample,
      rps: Number(payload.metrics.rps ?? ws.rps),
    });
  } else {
    ws.activeVUs = 0;
  }

  ws.status = payload.failed ? 'INCOMPLETE' : 'COMPLETED';
  ws.failureReason = payload.error || null;

  const allDone = Object.values(run.workerStates).every((w) =>
    ['COMPLETED', 'FAILED', 'INCOMPLETE', 'DISCONNECTED', 'STOPPED'].includes(w.status)
  );
  if (allDone && run.status === 'RUNNING') {
    const anyFailed = Object.values(run.workerStates).some((w) =>
      ['FAILED', 'INCOMPLETE', 'DISCONNECTED'].includes(w.status)
    );
    run.status = anyFailed ? 'PARTIAL_FAILURE' : 'COMPLETED';
    run.endedAt = new Date().toISOString();
    run.summary = aggregateRunMetrics(run);
    writeState(state);
    persistAggregatedSlaReport(run);
    appendEvent(runId, workerId, 'RUN_FINISHED', anyFailed ? 'WARN' : 'INFO', `Run finished with status ${run.status}.`);
  } else {
    run.summary = aggregateRunMetrics(run);
    writeState(state);
  }

  broadcast('run_update', run);
  return run;
}

async function stopDistributedRun(runId) {
  const state = readState();
  const run = state.runs.find((r) => r.runId === runId);
  if (!run) throw new Error('Distributed run not found');

  const workers = workerService.listWorkers();
  await Promise.allSettled(
    Object.keys(run.workerStates).map(async (wId) => {
      const w = workers.find((x) => x.workerId === wId);
      if (w && w.agentUrl) {
        await postJson(`${w.agentUrl}/agent/stop`, { runId }).catch(() => {});
      }
      if (run.workerStates[wId].status === 'RUNNING' || run.workerStates[wId].status === 'READY') {
        run.workerStates[wId].status = 'STOPPED';
        run.workerStates[wId].activeVUs = 0;
      }
    })
  );

  run.status = 'STOPPED';
  run.endedAt = new Date().toISOString();
  run.summary = aggregateRunMetrics(run);
  writeState(state);
  persistAggregatedSlaReport(run);
  appendEvent(runId, null, 'RUN_STOPPED', 'WARN', 'Run stopped safely by user.');
  broadcast('run_update', run);
  return run;
}

function listRuns() {
  return readState().runs;
}

function getRun(runId) {
  return readState().runs.find((r) => r.runId === runId) || null;
}

function listEvents(runId = null) {
  const state = readState();
  return runId ? state.events.filter((e) => e.runId === runId) : state.events.slice(0, 100);
}

module.exports = {
  registerSseClient,
  computeWorkerAssignments,
  startDistributedRun,
  ingestWorkerMetrics,
  completeWorkerRun,
  stopDistributedRun,
  listRuns,
  getRun,
  listEvents,
  aggregateRunMetrics,
  persistAggregatedSlaReport,
};
