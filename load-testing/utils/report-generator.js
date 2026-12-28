#!/usr/bin/env node
/**
 * Professional API Performance & Load Testing Report Generator
 * Produces a 13-section executive HTML dashboard (with 12 charts & PDF export),
 * raw JSON metrics, CSV summary, and appends to reports/history/history.json.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT_DIR = path.resolve(__dirname, '..');

// Turns a test type or API name into a safe folder name, e.g. "Login API / v2" -> "login-api-v2".
function slugForPath(value, fallback) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

// Finds Edge or Chrome so the HTML report can be printed to PDF without extra npm packages.
function findBrowserBinary() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
          'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
          'C:/Program Files/Google/Chrome/Application/chrome.exe',
          'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function renderPdf(htmlPath, pdfPath) {
  const bin = findBrowserBinary();
  if (!bin) return { ok: false, reason: 'Edge or Chrome not found' };
  const fileUrl = 'file:///' + htmlPath.replace(/\\/g, '/');
  const res = require('child_process').spawnSync(
    bin,
    ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdfPath}`, fileUrl],
    { timeout: 120000, encoding: 'utf8' }
  );
  if (res.status !== 0 || !fs.existsSync(pdfPath)) {
    return { ok: false, reason: String(res.stderr || 'PDF render failed').slice(0, 200) };
  }
  return { ok: true };
}

function parseArgs(argv) {
  const args = {
    summary: null,
    timeseries: null,
    pg: null,
    docker: null,
    env: 'local',
    testType: 'smoke',
    api: 'all',
    endpoint: '/api/*',
    method: 'MIXED',
    configuredVUs: 0,
    durationSec: 0,
    startTime: null,
    endTime: null,
    stages: null,
    targetRps: null,
    targetConcurrentUsers: null,
    errorSamples: [],
    responseSamples: [],
    traceRows: [],
    rateLimitSnapshot: null,
    rlStrategy: 'observe',
    channel: 'website',
    runId: null,
    historyOnly: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--history-only') args.historyOnly = true;
    else if (k === '--summary' && argv[i + 1]) args.summary = argv[++i];
    else if (k === '--timeseries' && argv[i + 1]) args.timeseries = argv[++i];
    else if (k === '--pg' && argv[i + 1]) args.pg = argv[++i];
    else if (k === '--docker' && argv[i + 1]) args.docker = argv[++i];
    else if (k === '--env' && argv[i + 1]) args.env = argv[++i];
    else if (k === '--type' && argv[i + 1]) args.testType = argv[++i];
    else if (k === '--api' && argv[i + 1]) args.api = argv[++i];
    else if (k === '--endpoint' && argv[i + 1]) args.endpoint = argv[++i];
    else if (k === '--method' && argv[i + 1]) args.method = argv[++i];
    else if (k === '--vus' && argv[i + 1]) args.configuredVUs = parseInt(argv[++i], 10);
    else if (k === '--duration' && argv[i + 1]) args.durationSec = parseFloat(argv[++i]);
    else if (k === '--target-rps' && argv[i + 1]) args.targetRps = parseFloat(argv[++i]);
    else if (k === '--target-vus' && argv[i + 1]) args.targetConcurrentUsers = parseInt(argv[++i], 10);
    else if (k === '--run-id' && argv[i + 1]) args.runId = argv[++i];
  }
  return args;
}

function safeReadJson(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function percentile(sortedArr, p) {
  if (!sortedArr.length) return 0;
  const idx = Math.ceil((p / 100) * sortedArr.length) - 1;
  return sortedArr[Math.max(0, Math.min(sortedArr.length - 1, idx))];
}

async function parseK6TimeSeries(ndjsonPath, totalDurationSec) {
  const bucketMs = totalDurationSec > 180 ? 5000 : 1000; // 1s buckets for <=3m runs, 5s for longer runs
  const bucketSec = bucketMs / 1000;
  const buckets = new Map();
  const reqIntervals = [];

  if (!ndjsonPath || !fs.existsSync(ndjsonPath)) {
    return { series: [], peakConcurrentReqs: 0, avgConcurrentReqs: 0, bucketSec };
  }

  const stream = fs.createReadStream(ndjsonPath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch (_) {
      continue;
    }
    if (entry.type !== 'Point' || !entry.data || !entry.data.time) continue;
    const endMs = new Date(entry.data.time).getTime();
    const sec = Math.floor(endMs / bucketMs) * bucketMs;
    if (!buckets.has(sec)) {
      buckets.set(sec, { ts: sec, vus: 0, reqs: 0, failed: 0, durations: [], concurrentReqs: 0 });
    }
    const b = buckets.get(sec);
    const val = entry.data.value;
    if (entry.metric === 'vus') {
      b.vus = Math.max(b.vus, val);
    } else if (entry.metric === 'http_reqs') {
      b.reqs += val;
    } else if (entry.metric === 'http_req_failed') {
      b.failed += val;
    } else if (entry.metric === 'http_req_duration') {
      b.durations.push(val);
      reqIntervals.push({ startMs: endMs - val, endMs });
    }
  }

  // Compute actual concurrent HTTP requests in flight per bucket via interval overlap
  for (const b of buckets.values()) {
    const bStart = b.ts;
    const bEnd = b.ts + bucketMs;
    let inFlight = 0;
    for (let i = 0; i < reqIntervals.length; i++) {
      if (reqIntervals[i].startMs <= bEnd && reqIntervals[i].endMs >= bStart) {
        inFlight += 1;
      }
    }
    b.concurrentReqs = inFlight;
  }

  const sorted = Array.from(buckets.values()).sort((a, b) => a.ts - b.ts);
  const t0 = sorted.length ? sorted[0].ts : 0;

  const series = sorted.map((b, idx) => {
    const durs = b.durations.slice().sort((x, y) => x - y);
    const avgDur = durs.length ? durs.reduce((s, x) => s + x, 0) / durs.length : 0;
    const succReqs = Math.max(0, b.reqs - b.failed);
    return {
      secOffset: Math.round((b.ts - t0) / 1000) + 1,
      ts: b.ts,
      vus: b.vus,
      concurrentReqs: b.concurrentReqs,
      totalReqs: b.reqs,
      successfulReqs: succReqs,
      failedReqs: b.failed,
      rps: Number((b.reqs / bucketSec).toFixed(2)),
      successRps: Number((succReqs / bucketSec).toFixed(2)),
      failedRps: Number((b.failed / bucketSec).toFixed(2)),
      errorRatePct: b.reqs > 0 ? Number(((b.failed / b.reqs) * 100).toFixed(2)) : 0,
      avgDurationMs: Number(avgDur.toFixed(2)),
      p95DurationMs: Number(percentile(durs, 95).toFixed(2)),
    };
  });

  const peakConcurrentReqs = series.length ? Math.max(...series.map((s) => s.concurrentReqs)) : 0;
  const avgConcurrentReqs = series.length
    ? Number((series.reduce((a, s) => a + s.concurrentReqs, 0) / series.length).toFixed(1))
    : 0;

  return { series, peakConcurrentReqs, avgConcurrentReqs, bucketSec };
}

function buildRateLimitAnalysis(snapshot, m, statusCodes, actualRps) {
  const endpoints = (snapshot && Array.isArray(snapshot.endpoints)) ? snapshot.endpoints : [];
  const k6Retries = getMetricVal(m, 'rate_limit_retries', 'count', 0);
  const k6QueueWaitAvgMs = Number(getMetricVal(m, 'rate_limit_queue_wait_ms', 'avg', 0).toFixed(2));
  const k6Queued = getMetricVal(m, 'rate_limit_queued_requests', 'count', 0);
  const summary = (snapshot && snapshot.summary) || {};

  return {
    collected: endpoints.length > 0,
    actualRps,
    total429: statusCodes.http429 || summary.throttled429Count || 0,
    retryCount: Math.max(k6Retries, summary.retryCount || 0),
    queuedRequests: k6Queued,
    avgQueueWaitMs: k6QueueWaitAvgMs,
    remainingBudget: summary.totalRemaining ?? null,
    totalCapacity: summary.totalCapacity ?? null,
    unknownCount: summary.unknownCount ?? (endpoints.length === 0 ? 1 : 0),
    endpoints: endpoints.map((ep) => ({
      key: ep.key,
      url: ep.url,
      method: ep.method,
      mode: ep.mode,
      detectionStatus: ep.effectiveStatus || ep.detectionStatus,
      detectionSource: ep.effectiveSource || ep.detectionSource,
      detectedLimit: ep.detectedLimit,
      configuredLimit: ep.manualConfig ? ep.manualConfig.maxRequests : null,
      effectiveLimit: ep.effectiveLimit,
      remaining: ep.remaining,
      scope: ep.scope,
      throttled429Count: ep.stats ? ep.stats.throttled429Count : 0,
      retryCount: ep.stats ? ep.stats.retryCount : 0,
      totalQueueWaitMs: ep.stats ? ep.stats.totalQueueWaitMs : 0,
    })),
  };
}

function buildUserSummary(traceRows = [], totalReqs = 0) {
  const rows = Array.isArray(traceRows) ? traceRows : [];
  if (rows.length === 0) {
    return {
      collected: false,
      credentialMode: 'NOT_COLLECTED',
      uniqueUsersTested: 0,
      usersPassed: 0,
      usersFailed: 0,
      userSuccessRatePct: 0,
      userFailureRatePct: 0,
      users: [],
    };
  }

  const byUser = new Map();
  for (const r of rows) {
    const key = String(r.account && r.account !== '-' ? r.account : `VU-${r.vu}`);
    if (!byUser.has(key)) {
      byUser.set(key, {
        account: key,
        vu: r.vu,
        requestsSent: 0,
        successCount: 0,
        failCount: 0,
        totalDurationMs: 0,
        lastStatus: r.status,
        authStatus: r.authStatus || '-',
        errorDetails: '',
      });
    }
    const u = byUser.get(key);
    u.requestsSent += 1;
    u.totalDurationMs += Number(r.durationMs || 0);
    u.lastStatus = r.status;
    if (r.authStatus && r.authStatus !== '-') u.authStatus = r.authStatus;
    if (r.result === 'PASS') {
      u.successCount += 1;
    } else {
      u.failCount += 1;
      if (!u.errorDetails && r.response) u.errorDetails = r.response;
    }
  }

  const users = Array.from(byUser.values()).map((u) => {
    const loginStatus = u.failCount === 0 ? 'PASS' : (u.successCount > 0 ? 'PARTIAL' : 'FAIL');
    return {
      account: u.account,
      vu: u.vu,
      requestsSent: u.requestsSent,
      successCount: u.successCount,
      failCount: u.failCount,
      lastStatus: u.lastStatus,
      authStatus: u.authStatus,
      loginStatus,
      avgDurationMs: u.requestsSent > 0 ? Number((u.totalDurationMs / u.requestsSent).toFixed(1)) : 0,
      errorDetails: u.errorDetails || '-',
    };
  });

  const uniqueUsersTested = users.length;
  const usersPassed = users.filter((u) => u.failCount === 0).length;
  const usersFailed = uniqueUsersTested - usersPassed;
  const userSuccessRatePct = uniqueUsersTested > 0 ? Number(((usersPassed / uniqueUsersTested) * 100).toFixed(2)) : 0;
  const userFailureRatePct = uniqueUsersTested > 0 ? Number(((usersFailed / uniqueUsersTested) * 100).toFixed(2)) : 0;

  let credentialMode = 'MULTI_USER';
  if (uniqueUsersTested === 1) {
    credentialMode = totalReqs > 1 ? 'SINGLE_USER_MULTI_REQUEST' : 'SINGLE_USER';
  }

  return {
    collected: true,
    credentialMode,
    uniqueUsersTested,
    usersPassed,
    usersFailed,
    userSuccessRatePct,
    userFailureRatePct,
    users: users.slice(0, 1000),
  };
}

function getMetricVal(metrics, name, field, fallback = 0) {
  const m = metrics && metrics[name];
  if (!m) return fallback;
  if (m.values && m.values[field] !== undefined) return m.values[field];
  if (m[field] !== undefined) return m[field];
  return fallback;
}

function renderSvgMultiLineChart(title, points, seriesDefs, unit = '') {
  if (!points || points.length === 0) {
    return `<div class="chart-card"><h4>${title}</h4><div class="not-collected-box">NOT COLLECTED — No time-series samples available</div></div>`;
  }
  const w = 520;
  const h = 190;
  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 30;

  let maxY = 1;
  for (const def of seriesDefs) {
    for (const p of points) {
      const v = Number(p[def.key] || 0);
      if (v > maxY) maxY = v;
    }
  }

  const polylines = seriesDefs.map((def) => {
    const coords = points.map((p, i) => {
      const x = padL + (points.length === 1 ? (w - padL - padR) / 2 : (i / (points.length - 1)) * (w - padL - padR));
      const y = h - padB - (Number(p[def.key] || 0) / (maxY || 1)) * (h - padT - padB);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return `<polyline fill="none" stroke="${def.color}" stroke-width="2.2" points="${coords.join(' ')}"/>`;
  });

  const legend = seriesDefs
    .map((d) => `<span class="legend-item"><i style="background:${d.color}"></i>${d.label}</span>`)
    .join('');

  const t0 = new Date(points[0].ts).toISOString().slice(11, 19);
  const t1 = new Date(points[points.length - 1].ts).toISOString().slice(11, 19);

  return `
  <div class="chart-card">
    <div class="chart-head"><h4>${title}</h4><div class="legend">${legend}</div></div>
    <svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="${title}">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#cbd5e1" stroke-width="1"/>
      <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#cbd5e1" stroke-width="1"/>
      <text x="4" y="${padT + 8}" font-size="10" fill="#64748b">${maxY.toFixed(1)}${unit}</text>
      <text x="4" y="${h - padB}" font-size="10" fill="#64748b">0${unit}</text>
      <text x="${padL}" y="${h - 8}" font-size="10" fill="#64748b">${t0}</text>
      <text x="${w - padR - 48}" y="${h - 8}" font-size="10" fill="#64748b">${t1}</text>
      ${polylines.join('\n      ')}
    </svg>
  </div>`;
}

function renderSvgBarChart(title, bars, unit = '') {
  if (!bars || bars.length === 0 || bars.every((b) => b.value === 0)) {
    return `<div class="chart-card"><h4>${title}</h4><div class="not-collected-box">No non-zero data points</div></div>`;
  }
  const w = 520;
  const h = 190;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const maxY = Math.max(...bars.map((b) => b.value), 1);
  const slotW = (w - padL - padR) / bars.length;
  const barW = Math.max(14, Math.min(44, slotW * 0.65));

  const rects = bars.map((b, i) => {
    const bh = (b.value / maxY) * (h - padT - padB);
    const x = padL + i * slotW + (slotW - barW) / 2;
    const y = h - padB - bh;
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" fill="${b.color}" rx="3"/>
      <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="#334155">${b.value}${unit}</text>
      <text x="${(x + barW / 2).toFixed(1)}" y="${h - 10}" text-anchor="middle" font-size="10" fill="#475569">${b.label}</text>`;
  });

  return `
  <div class="chart-card">
    <div class="chart-head"><h4>${title}</h4></div>
    <svg viewBox="0 0 ${w} ${h}" class="svg-chart" role="img" aria-label="${title}">
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="#cbd5e1" stroke-width="1"/>
      <line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="#cbd5e1" stroke-width="1"/>
      ${rects.join('\n')}
    </svg>
  </div>`;
}

function analyzeBottlenecksAndVerdict(r, thresholds) {
  const tp = r.throughput;
  const rt = r.responseTime;
  const cc = r.concurrency;
  const st = r.statusCodes;
  const db = r.database;
  const inf = r.infrastructure;
  const targets = r.targets;

  const bottlenecks = [];
  const recommendations = [];

  // 1 & 2: Low RPS / Low Successful RPS
  if (targets.targetRps !== null && tp.actualRps < targets.targetRps) {
    bottlenecks.push({
      issue: 'Low Requests Per Second (Below Target)',
      observed: `${tp.actualRps} RPS (Successful: ${tp.successfulRps} RPS)`,
      expected: `>= ${targets.targetRps} RPS`,
      severity: tp.actualRps < targets.targetRps * 0.5 ? 'CRITICAL' : 'HIGH',
      cause: 'Confirmed throughput shortfall. Possible causes: VU think-time/ramp limits, slow downstream latency, or rate-limiting.',
      investigation: 'Compare iteration duration vs response time and inspect HTTP 429/5xx responses.',
      optimization: 'Reduce artificial think-time if benchmarking max throughput, or scale backend workers/caching.',
    });
  }

  // 4: HTTP 429 Rate Limiting (investigated separately!)
  if (st.http429 > 0) {
    const pct429 = tp.totalRequests > 0 ? ((st.http429 / tp.totalRequests) * 100).toFixed(2) : '0';
    bottlenecks.push({
      issue: 'HTTP 429 Rate Limiting Triggered',
      observed: `${st.http429} requests (${pct429}%) returned HTTP 429`,
      expected: '0 rate-limited requests',
      severity: 'HIGH',
      cause: 'Confirmed API gateway / NestJS ThrottlerGuard rate limit triggered—not necessarily backend CPU/DB overload.',
      investigation: 'Verify rate-limit window and IP/user key rules in NestJS ThrottlerModule or Nginx.',
      optimization: 'Whitelist load-test IPs or use distinct test accounts/tokens in UAT if testing capacity above rate limit.',
    });
    recommendations.push('Coordinate with backend team on UAT rate-limit policies for load testing without disabling production security.');
  }

  // 3: High HTTP Failure %
  if (tp.errorRatePercent > thresholds.api.errorRatePercent) {
    bottlenecks.push({
      issue: 'High HTTP Failure Rate',
      observed: `${tp.errorRatePercent}% (${tp.failedRequests} failed of ${tp.totalRequests})`,
      expected: `< ${thresholds.api.errorRatePercent}%`,
      severity: tp.errorRatePercent > 10 ? 'CRITICAL' : 'HIGH',
      cause: `Confirmed elevated non-2xx responses (dominant error: ${st.mostFrequentError}).`,
      investigation: 'Inspect sanitized error samples in Section 6 and NestJS application logs.',
      optimization: 'Fix failing request validation, auth token handling, or upstream service errors.',
    });
  }

  // 5 & 6: Slow Response / High P95/P99
  if (rt.p95Ms > thresholds.api.p95Ms || rt.p99Ms > thresholds.api.p99Ms) {
    bottlenecks.push({
      issue: 'Elevated Tail Latency (P95 / P99)',
      observed: `P95=${rt.p95Ms} ms, P99=${rt.p99Ms} ms`,
      expected: `P95 < ${thresholds.api.p95Ms} ms, P99 < ${thresholds.api.p99Ms} ms`,
      severity: rt.p95Ms > thresholds.api.p95Ms * 1.5 ? 'CRITICAL' : 'MEDIUM',
      cause: `Confirmed latency above threshold (TTFB avg=${rt.ttfbAvgMs} ms). Possible causes: unindexed queries, N+1 TypeORM relations, or event-loop blocking.`,
      investigation: 'Inspect TTFB vs download time and profile slow NestJS endpoints.',
      optimization: 'Add Redis caching for read-heavy routes and optimize TypeORM query joins/indexes.',
    });
  }

  // 11 & 12: Connection failures / TLS / Network
  if (cc.connectionFailures > 0 || cc.connectionTimeouts > 0) {
    bottlenecks.push({
      issue: 'Connection Failures or Timeouts',
      observed: `${cc.connectionFailures} failures, ${cc.connectionTimeouts} timeouts`,
      expected: '0 failures / 0 timeouts',
      severity: 'CRITICAL',
      cause: 'Confirmed transport-level connection failures or request timeouts.',
      investigation: 'Check TLS certificates, load balancer keep-alive timeouts, and OS ephemeral port limits.',
      optimization: 'Enable HTTP keep-alive, increase socket backlog, and tune NestJS server timeouts.',
    });
  }

  // 7 & 8: Database (ONLY when COLLECTED)
  if (db.status === 'COLLECTED') {
    if (db.maxConnectionUtilizationPct > thresholds.database.maxConnectionUtilizationPercent) {
      bottlenecks.push({
        issue: 'PostgreSQL Connection Pool Exhaustion Risk',
        observed: `${db.maxConnectionUtilizationPct}% (${db.peakConnections}/${db.maxConnections})`,
        expected: `< ${thresholds.database.maxConnectionUtilizationPercent}%`,
        severity: 'HIGH',
        cause: 'Confirmed high PostgreSQL connection utilization.',
        investigation: 'Check pg_stat_activity for idle-in-transaction connections and TypeORM pool size.',
        optimization: 'Deploy PgBouncer in transaction pooling mode and tune TypeORM extra.max.',
      });
    }
    if (db.maxSlowQueries > thresholds.database.maxSlowQueriesCount || db.deadlocks > 0 || db.blockedQueries > 0) {
      bottlenecks.push({
        issue: 'PostgreSQL Slow Queries or Lock Contention',
        observed: `Slow=${db.maxSlowQueries}, Blocked=${db.blockedQueries}, Deadlocks=${db.deadlocks}`,
        expected: `Slow <= ${thresholds.database.maxSlowQueriesCount}, Blocked=0, Deadlocks=0`,
        severity: 'HIGH',
        cause: 'Confirmed database query latency or lock contention.',
        investigation: 'Run EXPLAIN ANALYZE on top queries in pg_stat_statements.',
        optimization: 'Add composite indexes and shorten transaction scopes.',
      });
    }
  }

  // 9 & 10: Docker Infrastructure (ONLY when COLLECTED)
  if (inf.status === 'COLLECTED') {
    if (inf.backendMaxCpuPct > thresholds.infrastructure.maxBackendCpuPercent) {
      bottlenecks.push({
        issue: 'Backend Container CPU Saturation',
        observed: `${inf.backendMaxCpuPct}%`,
        expected: `< ${thresholds.infrastructure.maxBackendCpuPercent}%`,
        severity: 'HIGH',
        cause: 'Confirmed NestJS container CPU saturation.',
        investigation: 'Profile Node.js CPU usage (bcrypt/JWT hashing or JSON serialization).',
        optimization: 'Scale NestJS replicas horizontally behind a load balancer.',
      });
    }
    if (inf.backendMaxMemPct > thresholds.infrastructure.maxBackendMemoryPercent) {
      bottlenecks.push({
        issue: 'Backend Container Memory Pressure',
        observed: `${inf.backendMaxMemPct}%`,
        expected: `< ${thresholds.infrastructure.maxBackendMemoryPercent}%`,
        severity: 'HIGH',
        cause: 'Confirmed high container memory usage.',
        investigation: 'Check heap snapshots and container OOMKill events.',
        optimization: 'Increase container memory limits or fix in-memory caching leaks.',
      });
    }
  }

  if (recommendations.length === 0 && bottlenecks.length === 0) {
    recommendations.push('No bottlenecks detected in collected API metrics. Connect PostgreSQL and Docker monitoring for full-stack sign-off.');
  } else {
    for (const b of bottlenecks) {
      if (!recommendations.includes(b.optimization)) recommendations.push(b.optimization);
    }
  }

  const verdictReasons = [];
  if (tp.errorRatePercent > thresholds.api.errorRatePercent) {
    verdictReasons.push(`Error Rate FAIL: Expected < ${thresholds.api.errorRatePercent}%, Received ${tp.errorRatePercent}% (${tp.failedRequests} failed of ${tp.totalRequests}).`);
  } else {
    verdictReasons.push(`HTTP Reliability PASS: ${tp.successfulRequests}/${tp.totalRequests} requests (${tp.successRatePercent}%) succeeded with 0%–${tp.errorRatePercent}% errors.`);
  }
  if (targets.targetRps !== null) {
    if (tp.actualRps < targets.targetRps) {
      verdictReasons.push(`Throughput FAIL: Expected >= ${targets.targetRps} RPS, Received ${tp.actualRps} RPS (with ${cc.peakActiveVUs} active VU(s) and ${rt.avgMs} ms avg latency).`);
    } else {
      verdictReasons.push(`Throughput PASS: Expected >= ${targets.targetRps} RPS, Received ${tp.actualRps} RPS.`);
    }
  }
  if (rt.avgMs > thresholds.api.avgMs) {
    verdictReasons.push(`Response Speed SLOW: Expected Avg <= ${thresholds.api.avgMs} ms, Received ${rt.avgMs} ms (+${(rt.avgMs - thresholds.api.avgMs).toFixed(2)} ms slower).`);
  }
  if (rt.p95Ms > thresholds.api.p95Ms) {
    verdictReasons.push(`P95 Latency FAIL: Expected < ${thresholds.api.p95Ms} ms, Received ${rt.p95Ms} ms.`);
  }
  if (targets.targetConcurrentUsers !== null && cc.peakActiveVUs < targets.targetConcurrentUsers) {
    verdictReasons.push(`Concurrency WARNING: Expected ${targets.targetConcurrentUsers} VUs, Ran with ${cc.peakActiveVUs} VU(s).`);
  }
  if (db.status !== 'COLLECTED') {
    verdictReasons.push('Database Monitoring NOT COLLECTED: PostgreSQL server was not connected.');
  }
  if (inf.status !== 'COLLECTED') {
    verdictReasons.push('Infrastructure Monitoring NOT COLLECTED: Docker container metrics were not collected.');
  }

  // Statuses
  const throughputStatus = targets.targetRps === null
    ? (tp.actualRps > 0 ? 'PASS' : 'FAIL')
    : (tp.actualRps >= targets.targetRps && tp.successfulRps >= targets.targetRps * 0.99 ? 'PASS' : 'FAIL');

  const concurrencyStatus = targets.targetConcurrentUsers === null
    ? (cc.peakActiveVUs > 0 ? 'PASS' : 'FAIL')
    : (cc.peakActiveVUs >= targets.targetConcurrentUsers ? 'PASS' : 'WARNING');

  const hasSuccessfulReqs = tp.totalRequests === 0 || tp.successfulRequests > 0;
  const responseTimeStatus = (hasSuccessfulReqs && rt.p95Ms <= thresholds.api.p95Ms && rt.p99Ms <= thresholds.api.p99Ms) ? 'PASS' : 'FAIL';
  const errorRateStatus = tp.errorRatePercent <= thresholds.api.errorRatePercent ? 'PASS' : 'FAIL';
  const apiStatus = (throughputStatus === 'PASS' && responseTimeStatus === 'PASS' && errorRateStatus === 'PASS') ? 'PASS' : 'FAIL';

  const dbStatus = db.status === 'COLLECTED'
    ? (db.maxConnectionUtilizationPct <= thresholds.database.maxConnectionUtilizationPercent && db.deadlocks === 0 ? 'PASS' : 'FAIL')
    : 'NOT COLLECTED';

  const infraStatus = inf.status === 'COLLECTED'
    ? (inf.backendMaxCpuPct <= thresholds.infrastructure.maxBackendCpuPercent && inf.containerRestarts === 0 ? 'PASS' : 'FAIL')
    : 'NOT COLLECTED';

  let overallResult = 'PASS';
  if (apiStatus === 'FAIL' || dbStatus === 'FAIL' || infraStatus === 'FAIL') overallResult = 'FAIL';
  else if (dbStatus === 'NOT COLLECTED' || infraStatus === 'NOT COLLECTED') overallResult = 'WARNING';

  const rootCauseAnalysis = [];
  if (st.http500 > 0) {
    const pct500 = tp.totalRequests > 0 ? ((st.http500 / tp.totalRequests) * 100).toFixed(2) : '0';
    rootCauseAnalysis.push({
      category: 'HTTP 500 Internal Server Error',
      status: 'CONFIRMED',
      evidence: `${st.http500} of ${tp.totalRequests} requests (${pct500}%) returned HTTP 500 (distinct from HTTP 429 rate limiting).`,
      detail: db.status === 'COLLECTED' && (db.maxConnectionUtilizationPct > 85 || db.blockedQueries > 0)
        ? 'Confirmed database connection pressure alongside HTTP 500s.'
        : 'Suspected backend unhandled exception, database connection pool exhaustion, or external SMS/downstream service failure (DB metrics not collected or normal).',
    });
    recommendations.push('Inspect backend application logs for the exact HTTP 500 stack trace and check DB connection pool acquisition timeouts and external SMS provider latency.');
  }
  if (st.http429 > 0) {
    const isIntentional = r.rlStrategy === 'stress';
    rootCauseAnalysis.push({
      category: isIntentional ? 'HTTP 429 (Intentional Rate-Limit Stress Test)' : 'HTTP 429 Rate Limit Capacity Exceeded',
      status: 'CONFIRMED',
      evidence: `${st.http429} requests returned HTTP 429${isIntentional ? ' during intentional stress-test mode' : ''}.`,
      detail: isIntentional
        ? 'Expected behavior under Intentional Rate Limit Stress Testing.'
        : 'Confirmed server rate-limit capacity exceeded. Enable "Respect Server Rate Limits" strategy or configure the endpoint limit to pace requests.',
    });
    if (!isIntentional) {
      recommendations.push('Reduce request arrival rate or enable "Respect Server Rate Limits" with the detected/configured endpoint budget.');
    }
  }
  if (rt.p95Ms > thresholds.api.p95Ms) {
    rootCauseAnalysis.push({
      category: 'High P95 Latency',
      status: 'CONFIRMED',
      evidence: `Measured P95 ${rt.p95Ms} ms > ${thresholds.api.p95Ms} ms SLA target.`,
      detail: 'Suspected backend processing delay, database query latency, or external service delay.',
    });
  }
  if (cc.connectionTimeouts > 0 || cc.connectionFailures > 0) {
    rootCauseAnalysis.push({
      category: 'Connection Timeouts / Transport Failures',
      status: 'CONFIRMED',
      evidence: `${cc.connectionTimeouts} timeouts, ${cc.connectionFailures} transport failures.`,
      detail: 'Suspected database pool exhaustion, connection acquisition bottleneck, or upstream socket saturation.',
    });
    recommendations.push('Investigate database connection pool exhaustion and server socket backlog when connection timeouts increase.');
  }

  return {
    overallResult,
    apiStatus,
    throughputStatus,
    concurrencyStatus,
    responseTimeStatus,
    errorRateStatus,
    dbStatus,
    infraStatus,
    verdictReasons,
    bottlenecks,
    rootCauseAnalysis,
    recommendations,
  };
}

function badge(status) {
  const s = String(status || 'NOT COLLECTED').toUpperCase();
  const cls = s === 'PASS' ? 'b-pass' : s === 'FAIL' ? 'b-fail' : s === 'WARNING' || s === 'INCOMPLETE' ? 'b-warn' : 'b-nc';
  return `<span class="badge ${cls}">${s}</span>`;
}

function buildHtml(r) {
  const v = r.verdict;
  const ti = r.testInfo;
  const tp = r.throughput;
  const cc = r.concurrency;
  const rt = r.responseTime;
  const st = r.statusCodes;
  const db = r.database;
  const inf = r.infrastructure;
  const tg = r.targets;

  const dbVal = (val, suf = '') => (db.status === 'COLLECTED' && val !== null && val !== undefined ? `${val}${suf}` : '<span class="nc">NOT COLLECTED</span>');
  const infVal = (val, suf = '') => (inf.status === 'COLLECTED' && val !== null && val !== undefined ? `${val}${suf}` : '<span class="nc">NOT COLLECTED</span>');

  const statusRows = [
    { code: 'HTTP 200 (OK)', count: st.http200 },
    { code: 'HTTP 201 (Created)', count: st.http201 },
    { code: 'HTTP 400 (Bad Request)', count: st.http400 },
    { code: 'HTTP 401 (Unauthorized)', count: st.http401 },
    { code: 'HTTP 403 (Forbidden)', count: st.http403 },
    { code: 'HTTP 404 (Not Found)', count: st.http404 },
    { code: 'HTTP 408 (Request Timeout)', count: st.http408 },
    { code: 'HTTP 429 (Rate Limited)', count: st.http429 },
    { code: 'HTTP 500 (Internal Server Error)', count: st.http500 },
    { code: 'HTTP 502 (Bad Gateway)', count: st.http502 },
    { code: 'HTTP 503 (Service Unavailable)', count: st.http503 },
    { code: 'Other HTTP Status Codes', count: st.other },
  ].map((row) => {
    const pct = tp.totalRequests > 0 ? ((row.count / tp.totalRequests) * 100).toFixed(2) : '0.00';
    return `<tr><td>${row.code}</td><td>${row.count}</td><td>${pct}%</td></tr>`;
  }).join('');

  const secRows = r.timeSeries.k6.slice(0, 60).map((s) => `
    <tr>
      <td>${s.secOffset}s</td>
      <td>${s.vus}</td>
      <td>${s.concurrentReqs}</td>
      <td>${s.rps}</td>
      <td>${s.successRps}</td>
      <td>${s.failedRps}</td>
      <td>${s.avgDurationMs} ms</td>
    </tr>`).join('');

  const compRows = [
    {
      metric: 'Concurrent Users (Peak VUs)',
      expected: tg.targetConcurrentUsers !== null ? `${tg.targetConcurrentUsers} VUs` : 'NOT CONFIGURED',
      actual: `${cc.peakActiveVUs} VUs`,
      status: tg.targetConcurrentUsers !== null ? (cc.peakActiveVUs >= tg.targetConcurrentUsers ? 'PASS' : 'FAIL') : 'NOT CONFIGURED',
    },
    {
      metric: 'Total Requests Per Second',
      expected: tg.targetRps !== null ? `${tg.targetRps} RPS` : 'NOT CONFIGURED',
      actual: `${tp.actualRps} RPS`,
      status: tg.targetRps !== null ? (tp.actualRps >= tg.targetRps ? 'PASS' : 'FAIL') : 'NOT CONFIGURED',
    },
    {
      metric: 'Successful Requests Per Second',
      expected: tg.targetRps !== null ? `${tg.targetRps} RPS` : 'NOT CONFIGURED',
      actual: `${tp.successfulRps} RPS`,
      status: tg.targetRps !== null ? (tp.successfulRps >= tg.targetRps ? 'PASS' : 'FAIL') : 'NOT CONFIGURED',
    },
    {
      metric: 'P95 Response Time',
      expected: `< ${r.thresholds.api.p95Ms} ms`,
      actual: `${rt.p95Ms} ms`,
      status: rt.p95Ms <= r.thresholds.api.p95Ms ? 'PASS' : 'FAIL',
    },
    {
      metric: 'P99 Response Time',
      expected: `< ${r.thresholds.api.p99Ms} ms`,
      actual: `${rt.p99Ms} ms`,
      status: rt.p99Ms <= r.thresholds.api.p99Ms ? 'PASS' : 'FAIL',
    },
    {
      metric: 'Error Rate',
      expected: `< ${r.thresholds.api.errorRatePercent}%`,
      actual: `${tp.errorRatePercent}%`,
      status: tp.errorRatePercent <= r.thresholds.api.errorRatePercent ? 'PASS' : 'FAIL',
    },
    {
      metric: 'Successful Request Percentage',
      expected: `>= ${r.thresholds.api.minSuccessRatePercent}%`,
      actual: `${tp.successRatePercent}%`,
      status: tp.successRatePercent >= r.thresholds.api.minSuccessRatePercent ? 'PASS' : 'FAIL',
    },
  ].map((row) => `<tr><td>${row.metric}</td><td>${row.expected}</td><td>${row.actual}</td><td>${badge(row.status)}</td></tr>`).join('');

  const bnHtml = v.bottlenecks.length === 0
    ? '<p class="ok-msg">No API bottlenecks identified from collected metrics.</p>'
    : v.bottlenecks.map((b) => `
      <div class="bn-card">
        <div class="bn-head"><strong>${b.issue}</strong> ${badge(b.severity === 'CRITICAL' || b.severity === 'HIGH' ? 'FAIL' : 'WARNING')}</div>
        <div class="bn-grid">
          <div><span>Observed:</span> ${b.observed}</div>
          <div><span>Expected:</span> ${b.expected}</div>
          <div><span>Root Cause:</span> ${b.cause}</div>
          <div><span>Investigation:</span> ${b.investigation}</div>
          <div><span>Optimization:</span> ${b.optimization}</div>
        </div>
      </div>`).join('');

  const stagesSummary = ti.stages && ti.stages.length
    ? ti.stages.map((s) => `${s.target} VUs (${s.duration})`).join(' → ')
    : `${ti.configuredVUs} VUs`;

  const pQuantilesBars = [
    { label: 'P50', value: rt.p50Ms, color: '#2563eb' },
    { label: 'P90', value: rt.p90Ms, color: '#7c3aed' },
    { label: 'P95', value: rt.p95Ms, color: '#d97706' },
    { label: 'P99', value: rt.p99Ms, color: '#dc2626' },
  ];

  const statusBars = [
    { label: '200', value: st.http200, color: '#16a34a' },
    { label: '201', value: st.http201, color: '#22c55e' },
    { label: '400', value: st.http400, color: '#f59e0b' },
    { label: '401', value: st.http401, color: '#eab308' },
    { label: '429', value: st.http429, color: '#ea580c' },
    { label: '5xx', value: st.http500 + st.http502 + st.http503, color: '#dc2626' },
    { label: 'Other', value: st.other, color: '#64748b' },
  ];

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>${ti.projectName} — API Performance & Load Testing Report (${r.runId})</title>
<style>
  :root { --bg: #f1f5f9; --card: #ffffff; --text: #0f172a; --muted: #475569; --border: #e2e8f0; --primary: #1d4ed8; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); margin: 0; padding: 24px; line-height: 1.5; }
  .wrap { max-width: 1240px; margin: 0 auto; }
  .topbar { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px 24px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 18px; }
  .topbar h1 { margin: 0; font-size: 21px; }
  .topbar p { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
  .btn-print { background: var(--primary); color: #fff; border: none; padding: 9px 14px; border-radius: 6px; font-weight: 600; cursor: pointer; font-size: 13px; }
  .section { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 20px 24px; margin-bottom: 18px; }
  .section h2 { margin: 0 0 14px; font-size: 17px; border-bottom: 1px solid var(--border); padding-bottom: 8px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
  .kv { background: #f8fafc; border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; }
  .kv .k { font-size: 11px; text-transform: uppercase; color: var(--muted); letter-spacing: 0.04em; }
  .kv .v { font-size: 16px; font-weight: 700; margin-top: 2px; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .b-pass { background: #dcfce7; color: #166534; }
  .b-fail { background: #fee2e2; color: #991b1b; }
  .b-warn { background: #fef3c7; color: #92400e; }
  .b-nc { background: #e2e8f0; color: #475569; }
  .nc { color: #92400e; font-size: 13px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
  th { background: #f8fafc; font-weight: 600; color: var(--muted); font-size: 12px; text-transform: uppercase; }
  .charts-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(480px, 1fr)); gap: 16px; }
  .chart-card { border: 1px solid var(--border); border-radius: 8px; padding: 12px; background: #fff; }
  .chart-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
  .chart-card h4 { margin: 0; font-size: 14px; }
  .legend { display: flex; gap: 10px; font-size: 11px; color: var(--muted); }
  .legend-item i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: middle; }
  .svg-chart { width: 100%; height: auto; display: block; }
  .not-collected-box { padding: 34px 14px; text-align: center; background: #fffbeb; border: 1px dashed #f59e0b; border-radius: 6px; color: #92400e; font-size: 13px; font-weight: 600; }
  .note { background: #f8fafc; border-left: 4px solid var(--primary); padding: 10px 14px; margin-top: 12px; font-size: 13px; color: var(--muted); }
  .bn-card { border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; background: #fffafa; }
  .bn-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
  .bn-grid { display: grid; gap: 4px; font-size: 13px; }
  .bn-grid span { font-weight: 600; color: var(--muted); }
  .ok-msg { color: #166534; font-weight: 600; }
  @media print { body { background: #fff; padding: 0; } .btn-print { display: none; } .section { break-inside: avoid; } }
</style>
</head>
<body>
<div class="wrap">
  <div class="topbar">
    <div>
      <h1>${ti.projectName} — API Performance & Load Testing Report</h1>
      <p>Run ID: <strong>${r.runId}</strong> | Environment: <strong>${ti.environment}</strong> | Scenario: <strong>${ti.testType.toUpperCase()}</strong></p>
    </div>
    <div>
      ${badge(v.overallResult)}
      <button class="btn-print" onclick="window.print()" style="margin-left:8px;">Export / Print PDF</button>
    </div>
  </div>

  <!-- 1. Test Information -->
  <div class="section">
    <h2>1. Test Information</h2>
    <div class="grid">
      <div class="kv"><div class="k">Project Name</div><div class="v">${ti.projectName}</div></div>
      <div class="kv"><div class="k">Environment</div><div class="v">${ti.environment}</div></div>
      <div class="kv"><div class="k">API Name</div><div class="v">${ti.apiName}</div></div>
      <div class="kv"><div class="k">HTTP Method & Endpoint</div><div class="v">${ti.httpMethod} ${ti.endpoint}</div></div>
      <div class="kv"><div class="k">Start Time (UTC)</div><div class="v" style="font-size:13px;">${ti.startTime}</div></div>
      <div class="kv"><div class="k">End Time (UTC)</div><div class="v" style="font-size:13px;">${ti.endTime}</div></div>
      <div class="kv"><div class="k">Total Duration</div><div class="v">${ti.durationSeconds} s</div></div>
      <div class="kv"><div class="k">Configured Max VUs</div><div class="v">${ti.configuredVUs}</div></div>
      <div class="kv"><div class="k">Actual Max Active VUs</div><div class="v">${cc.peakActiveVUs}</div></div>
      <div class="kv"><div class="k">Configured Target RPS</div><div class="v">${tg.targetRps !== null ? `${tg.targetRps} RPS` : 'NOT CONFIGURED'}</div></div>
      <div class="kv"><div class="k">Test Scenario Type</div><div class="v">${ti.testType.toUpperCase()}</div></div>
      <div class="kv"><div class="k">Stages / Ramp-Up</div><div class="v" style="font-size:12px;">${stagesSummary}</div></div>
    </div>
  </div>

  <!-- 2. Performance Summary -->
  <div class="section">
    <h2>2. Performance Summary</h2>
    <div class="grid">
      <div class="kv"><div class="k">Total Requests</div><div class="v">${tp.totalRequests}</div></div>
      <div class="kv"><div class="k">Success Rate</div><div class="v">${tp.successRatePercent}%</div></div>
      <div class="kv"><div class="k">Actual RPS</div><div class="v">${tp.actualRps} RPS</div></div>
      <div class="kv"><div class="k">Successful RPS</div><div class="v">${tp.successfulRps} RPS</div></div>
      <div class="kv"><div class="k">P95 Latency</div><div class="v">${rt.p95Ms} ms</div></div>
      <div class="kv"><div class="k">Error Rate</div><div class="v">${tp.errorRatePercent}%</div></div>
      <div class="kv"><div class="k">Peak Concurrent Reqs</div><div class="v">${cc.peakConcurrentReqs}</div></div>
      <div class="kv"><div class="k">Overall Verdict</div><div class="v">${badge(v.overallResult)}</div></div>
    </div>
  </div>

  <!-- 3. Throughput Analysis -->
  <div class="section">
    <h2>3. Throughput Analysis</h2>
    <table>
      <thead><tr><th>Metric</th><th>Measured / Configured Value</th><th>Description</th></tr></thead>
      <tbody>
        <tr><td>Total Requests</td><td><strong>${tp.totalRequests}</strong></td><td>Total HTTP requests sent during the test</td></tr>
        <tr><td>Successful Requests</td><td><strong>${tp.successfulRequests}</strong></td><td>Requests passing expected status/response checks</td></tr>
        <tr><td>Failed Requests</td><td><strong>${tp.failedRequests}</strong></td><td>Requests failing HTTP status or transport</td></tr>
        <tr><td>Actual RPS</td><td><strong>${tp.actualRps} RPS</strong></td><td>Total requests processed per second</td></tr>
        <tr><td>Successful RPS</td><td><strong>${tp.successfulRps} RPS</strong></td><td>Successful requests processed per second</td></tr>
        <tr><td>Failed RPS</td><td><strong>${tp.failedRps} RPS</strong></td><td>Failed requests per second</td></tr>
        <tr><td>Peak RPS</td><td><strong>${tp.peakRps} RPS</strong></td><td>Highest observed throughput in a measurement interval</td></tr>
        <tr><td>Average RPS</td><td><strong>${tp.avgBucketRps} RPS</strong></td><td>Mean throughput across active intervals</td></tr>
        <tr><td>Target RPS</td><td><strong>${tg.targetRps !== null ? `${tg.targetRps} RPS` : 'NOT CONFIGURED'}</strong></td><td>Configured expected requests per second</td></tr>
        <tr><td>RPS Achievement</td><td><strong>${tp.rpsAchievementPct !== null ? `${tp.rpsAchievementPct}%` : 'NOT CONFIGURED'}</strong></td><td>Actual throughput compared against target</td></tr>
      </tbody>
    </table>
    <div class="note">${tp.assessment}</div>
    <h4 style="margin:16px 0 6px;">Interval-by-Interval Throughput (${r.timeSeries.bucketSec}s buckets)</h4>
    <table>
      <thead><tr><th>Time</th><th>Active VUs</th><th>Concurrent Reqs</th><th>Total RPS</th><th>Successful RPS</th><th>Failed RPS</th><th>Avg Latency</th></tr></thead>
      <tbody>${secRows || '<tr><td colspan="7">No time-series samples collected</td></tr>'}</tbody>
    </table>
  </div>

  <!-- 4. Concurrent User & Connection Analysis -->
  <div class="section">
    <h2>4. Concurrent User & Connection Analysis</h2>
    <div class="grid">
      <div class="kv"><div class="k">Configured Max VUs</div><div class="v">${ti.configuredVUs}</div></div>
      <div class="kv"><div class="k">Actual Active VUs (Avg)</div><div class="v">${cc.avgActiveVUs}</div></div>
      <div class="kv"><div class="k">Peak Active VUs</div><div class="v">${cc.peakActiveVUs}</div></div>
      <div class="kv"><div class="k">Peak Concurrent HTTP Reqs</div><div class="v">${cc.peakConcurrentReqs}</div></div>
      <div class="kv"><div class="k">Avg Concurrent HTTP Reqs</div><div class="v">${cc.avgConcurrentReqs}</div></div>
      <div class="kv"><div class="k">HTTP Connection Reuse</div><div class="v">${cc.connectionReusePct}% (${cc.newConnections} new)</div></div>
      <div class="kv"><div class="k">Connection Establish (Avg)</div><div class="v">${rt.tcpConnectAvgMs} ms</div></div>
      <div class="kv"><div class="k">Connection Wait (Blocked Avg)</div><div class="v">${rt.blockedAvgMs} ms</div></div>
      <div class="kv"><div class="k">Connection Errors / Failures</div><div class="v">${cc.connectionFailures}</div></div>
      <div class="kv"><div class="k">Connection Timeouts</div><div class="v">${cc.connectionTimeouts}</div></div>
      <div class="kv"><div class="k">OS TCP Socket Count</div><div class="v"><span class="nc">NOT COLLECTED</span></div></div>
      <div class="kv"><div class="k">PostgreSQL Active Conns</div><div class="v">${dbVal(db.maxActiveConnections)}</div></div>
    </div>
    <div class="note"><strong>Metric Distinction:</strong> K6 Virtual Users (${cc.peakActiveVUs} peak), Concurrent HTTP Requests in flight (${cc.peakConcurrentReqs} peak), OS TCP Connections (NOT COLLECTED), and PostgreSQL Connections (${db.status === 'COLLECTED' ? db.peakConnections : 'NOT COLLECTED'}) are distinct layers and are never conflated.</div>
  </div>

  <!-- 5. Response Time Analysis -->
  <div class="section">
    <h2>5. Response Time Analysis</h2>
    <div class="grid">
      <div class="kv"><div class="k">Average Response Time</div><div class="v">${rt.avgMs} ms</div></div>
      <div class="kv"><div class="k">Min / Max</div><div class="v">${rt.minMs} / ${rt.maxMs} ms</div></div>
      <div class="kv"><div class="k">P50 / P90</div><div class="v">${rt.p50Ms} / ${rt.p90Ms} ms</div></div>
      <div class="kv"><div class="k">P95 / P99</div><div class="v">${rt.p95Ms} / ${rt.p99Ms} ms</div></div>
      <div class="kv"><div class="k">Avg Successful Latency</div><div class="v">${rt.avgSuccessMs !== null ? `${rt.avgSuccessMs} ms` : 'N/A'}</div></div>
      <div class="kv"><div class="k">Avg Failed Latency</div><div class="v">${rt.avgFailedMs !== null ? `${rt.avgFailedMs} ms` : 'N/A'}</div></div>
      <div class="kv"><div class="k">DNS Lookup (Avg)</div><div class="v">${rt.dnsLookupAvgMs} ms</div></div>
      <div class="kv"><div class="k">TCP Connect (Avg)</div><div class="v">${rt.tcpConnectAvgMs} ms</div></div>
      <div class="kv"><div class="k">TLS Handshake (Avg)</div><div class="v">${rt.tlsHandshakeAvgMs} ms</div></div>
      <div class="kv"><div class="k">TTFB / Waiting (Avg)</div><div class="v">${rt.ttfbAvgMs} ms</div></div>
      <div class="kv"><div class="k">Download / Receiving (Avg)</div><div class="v">${rt.downloadAvgMs} ms</div></div>
    </div>
    <div class="note">${rt.assessment}</div>
  </div>

  <!-- 6. HTTP Error & Status Code Analysis -->
  <div class="section">
    <h2>6. HTTP Error & Status Code Analysis</h2>
    <table>
      <thead><tr><th>Status Code</th><th>Count</th><th>Percentage</th></tr></thead>
      <tbody>${statusRows}</tbody>
    </table>
    <div class="note">
      <strong>Most Frequent Error:</strong> ${st.mostFrequentError} — ${st.mostFrequentCause}<br/>
      ${st.http429 > 0 ? `<strong>Rate-Limiting Investigation:</strong> ${st.http429} requests received HTTP 429. This reflects an enforced rate limit rather than raw CPU/DB exhaustion.` : ''}
    </div>
    ${r.failedRequests && r.failedRequests.length ? `<h4 style="margin:14px 0 6px;">Failed Requests (first ${r.failedRequests.length})</h4><table><thead><tr><th>VU</th><th>Account</th><th>Method</th><th>URL</th><th>Status</th><th>Time</th><th>Response</th></tr></thead><tbody>${r.failedRequests.map((f) => `<tr><td>${f.vu}</td><td>${f.account}</td><td>${f.method}</td><td style="font-family:monospace;font-size:12px;">${f.url}</td><td>${f.status}</td><td>${f.durationMs} ms</td><td><code style="font-size:11px;word-break:break-all;">${f.response}</code></td></tr>`).join('')}</tbody></table>` : ''}
    ${r.errorSamples && r.errorSamples.length ? `<h4 style="margin:14px 0 6px;">Sanitized Error Response Samples</h4><ul>${r.errorSamples.map((e) => `<li><strong>HTTP ${e.status}:</strong> <code>${e.message}</code></li>`).join('')}</ul>` : ''}
    ${r.responseSamples && r.responseSamples.length ? `<h4 style="margin:14px 0 6px;">API Request & Response Samples (Sanitized)</h4><table><thead><tr><th>Method</th><th>URL</th><th>Request Payload</th><th>Status</th><th>Time</th><th>Result</th><th>Response Body</th></tr></thead><tbody>${r.responseSamples.map((s) => `<tr><td>${s.method}</td><td style="font-family:monospace;font-size:12px;">${s.url}</td><td><code style="font-size:11px;word-break:break-all;">${s.reqPayload || '-'}</code></td><td>${s.status}</td><td>${s.durationMs} ms</td><td>${badge(s.result)}</td><td><code style="font-size:11px;word-break:break-all;">${s.body}</code></td></tr>`).join('')}</tbody></table>` : ''}
  </div>

  <!-- 7. Expected vs Actual Comparison -->
  <div class="section">
    <h2>7. Expected vs Actual API Performance</h2>
    <table>
      <thead><tr><th>Performance Metric</th><th>Expected</th><th>Actual</th><th>Status</th></tr></thead>
      <tbody>${compRows}</tbody>
    </table>
  </div>

  <!-- 8. Database Performance -->
  <div class="section">
    <h2>8. Database Performance (PostgreSQL)</h2>
    <div class="grid">
      <div class="kv"><div class="k">Max Connections Limit</div><div class="v">${dbVal(db.maxConnections)}</div></div>
      <div class="kv"><div class="k">Active Connections (Peak)</div><div class="v">${dbVal(db.maxActiveConnections)}</div></div>
      <div class="kv"><div class="k">Idle Connections (Avg)</div><div class="v">${dbVal(db.avgIdleConnections)}</div></div>
      <div class="kv"><div class="k">Peak Total Connections</div><div class="v">${dbVal(db.peakConnections)}</div></div>
      <div class="kv"><div class="k">Connection Utilization</div><div class="v">${dbVal(db.maxConnectionUtilizationPct, '%')}</div></div>
      <div class="kv"><div class="k">Waiting / Blocked Queries</div><div class="v">${dbVal(db.blockedQueries)}</div></div>
      <div class="kv"><div class="k">Avg Query Execution Time</div><div class="v">${dbVal(db.avgQueryTimeMs, ' ms')}</div></div>
      <div class="kv"><div class="k">Slow / Long-Running Queries</div><div class="v">${dbVal(db.maxSlowQueries)}</div></div>
      <div class="kv"><div class="k">Deadlocks</div><div class="v">${dbVal(db.deadlocks)}</div></div>
      <div class="kv"><div class="k">Database CPU / Memory</div><div class="v">${infVal(inf.dbMaxCpuPct, '%')} / ${infVal(inf.dbMaxMemPct, '%')}</div></div>
    </div>
    ${db.status !== 'COLLECTED' ? `<div class="note"><strong>PostgreSQL Status: NOT COLLECTED</strong> — ${db.reason}</div>` : ''}
  </div>

  <!-- 9. Infrastructure Performance -->
  <div class="section">
    <h2>9. Infrastructure Performance (Docker)</h2>
    <div class="grid">
      <div class="kv"><div class="k">Backend CPU (Peak)</div><div class="v">${infVal(inf.backendMaxCpuPct, '%')}</div></div>
      <div class="kv"><div class="k">Backend Memory (Peak)</div><div class="v">${infVal(inf.backendMaxMemPct, '%')}</div></div>
      <div class="kv"><div class="k">Database CPU (Peak)</div><div class="v">${infVal(inf.dbMaxCpuPct, '%')}</div></div>
      <div class="kv"><div class="k">Database Memory (Peak)</div><div class="v">${infVal(inf.dbMaxMemPct, '%')}</div></div>
      <div class="kv"><div class="k">Network I/O</div><div class="v">${infVal(inf.lastNetIO)}</div></div>
      <div class="kv"><div class="k">Container Restarts</div><div class="v">${infVal(inf.containerRestarts)}</div></div>
      <div class="kv"><div class="k">Health Status</div><div class="v">${infVal(inf.healthStatus)}</div></div>
      <div class="kv"><div class="k">Resource Limits</div><div class="v">${infVal(inf.resourceLimits)}</div></div>
    </div>
    ${inf.status !== 'COLLECTED' ? `<div class="note"><strong>Infrastructure Status: NOT COLLECTED</strong> — ${inf.reason}</div>` : ''}
  </div>

  <!-- 10. Performance Charts (12 Charts) -->
  <div class="section">
    <h2>10. Performance Charts</h2>
    <div class="charts-grid">
      ${renderSvgMultiLineChart('1. Virtual Users Over Time', r.timeSeries.k6, [{ key: 'vus', label: 'Active VUs', color: '#2563eb' }])}
      ${renderSvgMultiLineChart('2. Concurrent Requests Over Time', r.timeSeries.k6, [{ key: 'concurrentReqs', label: 'In-Flight Reqs', color: '#0ea5e9' }])}
      ${renderSvgMultiLineChart('3. Requests Per Second Over Time', r.timeSeries.k6, [{ key: 'rps', label: 'Total RPS', color: '#059669' }])}
      ${renderSvgMultiLineChart('4. Successful vs Failed RPS', r.timeSeries.k6, [{ key: 'successRps', label: 'Success RPS', color: '#16a34a' }, { key: 'failedRps', label: 'Failed RPS', color: '#dc2626' }])}
      ${renderSvgMultiLineChart('5. Response Time Over Time (ms)', r.timeSeries.k6, [{ key: 'avgDurationMs', label: 'Avg (ms)', color: '#7c3aed' }, { key: 'p95DurationMs', label: 'P95 (ms)', color: '#d97706' }], 'ms')}
      ${renderSvgBarChart('6. P50 / P90 / P95 / P99 Latency', pQuantilesBars, 'ms')}
      ${renderSvgBarChart('7. HTTP Status Code Distribution', statusBars)}
      ${renderSvgMultiLineChart('8. Error Rate Over Time (%)', r.timeSeries.k6, [{ key: 'errorRatePct', label: 'Error %', color: '#dc2626' }], '%')}
      ${renderSvgMultiLineChart('9. PostgreSQL Connections Over Time', r.timeSeries.pg, [{ key: 'total_connections', label: 'Total Conns', color: '#0284c7' }])}
      ${renderSvgMultiLineChart('10. Backend CPU Usage Over Time (%)', r.timeSeries.docker, [{ key: 'backendCpuPct', label: 'Backend CPU %', color: '#d97706' }], '%')}
      ${renderSvgMultiLineChart('11. Backend Memory Usage Over Time (%)', r.timeSeries.docker, [{ key: 'backendMemPct', label: 'Backend RAM %', color: '#9333ea' }], '%')}
      ${renderSvgMultiLineChart('12. Database CPU & Memory Over Time (%)', r.timeSeries.docker, [{ key: 'dbCpuPct', label: 'DB CPU %', color: '#0d9488' }, { key: 'dbMemPct', label: 'DB RAM %', color: '#2563eb' }], '%')}
    </div>
  </div>

  <!-- 11. Bottleneck Analysis -->
  <div class="section">
    <h2>11. Bottleneck Analysis</h2>
    ${bnHtml}
  </div>

  <!-- 12. Optimization Recommendations -->
  <div class="section">
    <h2>12. Optimization Recommendations</h2>
    <ul>${v.recommendations.map((rec) => `<li>${rec}</li>`).join('')}</ul>
  </div>

  <!-- 13. Final Verdict -->
  <div class="section">
    <h2>13. Final Verdict</h2>
    <div class="grid" style="margin-bottom:14px;">
      <div class="kv"><div class="k">Overall Test Result</div><div class="v">${badge(v.overallResult)}</div></div>
      <div class="kv"><div class="k">API Performance</div><div class="v">${badge(v.apiStatus)}</div></div>
      <div class="kv"><div class="k">Throughput Status</div><div class="v">${badge(v.throughputStatus)}</div></div>
      <div class="kv"><div class="k">Concurrency Status</div><div class="v">${badge(v.concurrencyStatus)}</div></div>
      <div class="kv"><div class="k">Response Time Status</div><div class="v">${badge(v.responseTimeStatus)}</div></div>
      <div class="kv"><div class="k">Error Rate Status</div><div class="v">${badge(v.errorRateStatus)}</div></div>
      <div class="kv"><div class="k">Database Monitoring</div><div class="v">${badge(v.dbStatus)}</div></div>
      <div class="kv"><div class="k">Infrastructure Monitoring</div><div class="v">${badge(v.infraStatus)}</div></div>
    </div>
    <div class="note">
      <strong>Executive Summary:</strong>
      Applied up to <strong>${cc.peakActiveVUs} active VUs</strong> (peak <strong>${cc.peakConcurrentReqs} concurrent HTTP requests</strong>) over <strong>${ti.durationSeconds}s</strong>.
      The API processed <strong>${tp.totalRequests} total requests</strong> at <strong>${tp.actualRps} RPS</strong>, successfully handling <strong>${tp.successfulRequests} requests (${tp.successfulRps} RPS)</strong> with <strong>${tp.failedRequests} failures (${tp.errorRatePercent}%)</strong>.
      ${tg.targetRps !== null ? `Configured target of <strong>${tg.targetRps} RPS</strong> was <strong>${tp.actualRps >= tg.targetRps ? 'MET' : 'NOT MET'}</strong>.` : 'No explicit RPS target was configured.'}
      ${v.bottlenecks.length > 0 ? `Primary bottleneck: <strong>${v.bottlenecks[0].issue}</strong>.` : 'No critical API bottlenecks observed.'}
    </div>
  </div>
</div>
</body>
</html>`;
}

async function generateReport(args) {
  const thresholds = safeReadJson(path.join(ROOT_DIR, 'config', 'thresholds.json')) || {
    api: { p95Ms: 1000, p99Ms: 2000, errorRatePercent: 1.0, minSuccessRatePercent: 99.0, targetRps: null, targetConcurrentUsers: null },
    database: { maxConnectionUtilizationPercent: 80, maxSlowQueriesCount: 5, maxDeadlocks: 0, maxBlockedLocks: 0 },
    infrastructure: { maxBackendCpuPercent: 85, maxBackendMemoryPercent: 85, maxContainerRestarts: 0 },
  };

  const summary = safeReadJson(args.summary);
  if (!summary || !summary.metrics) {
    throw new Error(`Valid K6 summary JSON not found at: ${args.summary}`);
  }
  const m = summary.metrics;
  const durationSec = Math.max(0.1, Number(args.durationSec || 1));
  const totalReqs = getMetricVal(m, 'http_reqs', 'count', 0);
  const failedCount = getMetricVal(m, 'http_req_failed', 'passes', 0);
  const succCount = Math.max(0, totalReqs - failedCount);
  const errRatePct = totalReqs > 0 ? Number(((failedCount / totalReqs) * 100).toFixed(2)) : 0;
  const succRatePct = totalReqs > 0 ? Number(((succCount / totalReqs) * 100).toFixed(2)) : 0;

  const tsData = await parseK6TimeSeries(args.timeseries, durationSec);
  const series = tsData.series;

  const actualRps = Number(getMetricVal(m, 'http_reqs', 'rate', totalReqs / durationSec).toFixed(2));
  const successfulRps = Number((succCount / durationSec).toFixed(2));
  const failedRps = Number((failedCount / durationSec).toFixed(2));
  const peakRps = series.length ? Math.max(...series.map((s) => s.rps)) : actualRps;
  const avgBucketRps = series.length ? Number((series.reduce((a, s) => a + s.rps, 0) / series.length).toFixed(2)) : actualRps;

  const targetRps = args.targetRps !== null && args.targetRps !== undefined
    ? args.targetRps
    : (thresholds.api.targetRps !== undefined ? thresholds.api.targetRps : null);
  const targetConcurrentUsers = args.targetConcurrentUsers !== null && args.targetConcurrentUsers !== undefined
    ? args.targetConcurrentUsers
    : (thresholds.api.targetConcurrentUsers !== undefined ? thresholds.api.targetConcurrentUsers : null);

  const rpsAchievementPct = targetRps ? Number(((actualRps / targetRps) * 100).toFixed(1)) : null;

  const peakActiveVUs = getMetricVal(m, 'vus_max', 'max', getMetricVal(m, 'vus', 'max', args.configuredVUs));
  const avgActiveVUs = series.length ? Number((series.reduce((a, s) => a + s.vus, 0) / series.length).toFixed(1)) : peakActiveVUs;
  const newConnections = getMetricVal(m, 'http_new_connections', 'count', 0);
  const connectionReusePct = totalReqs > 0 ? Number((((totalReqs - Math.min(totalReqs, newConnections)) / totalReqs) * 100).toFixed(1)) : 0;

  const statusCodes = {
    http200: getMetricVal(m, 'http_status_200', 'count', 0),
    http201: getMetricVal(m, 'http_status_201', 'count', 0),
    http400: getMetricVal(m, 'http_status_400', 'count', getMetricVal(m, 'http_errors_400', 'count', 0)),
    http401: getMetricVal(m, 'http_status_401', 'count', getMetricVal(m, 'http_errors_401', 'count', 0)),
    http403: getMetricVal(m, 'http_status_403', 'count', getMetricVal(m, 'http_errors_403', 'count', 0)),
    http404: getMetricVal(m, 'http_status_404', 'count', getMetricVal(m, 'http_errors_404', 'count', 0)),
    http408: getMetricVal(m, 'http_status_408', 'count', 0),
    http429: getMetricVal(m, 'http_status_429', 'count', getMetricVal(m, 'http_errors_429', 'count', 0)),
    http500: getMetricVal(m, 'http_status_500', 'count', getMetricVal(m, 'http_errors_500', 'count', 0)),
    http502: getMetricVal(m, 'http_status_502', 'count', 0),
    http503: getMetricVal(m, 'http_status_503', 'count', 0),
    other: getMetricVal(m, 'http_status_other', 'count', 0),
  };

  const errEntries = [
    ['HTTP 429 (Rate Limited)', statusCodes.http429, 'Rate limiter / ThrottlerGuard enforced request cap.'],
    ['HTTP 400 (Bad Request)', statusCodes.http400, 'Request payload failed DTO or schema validation.'],
    ['HTTP 401 (Unauthorized)', statusCodes.http401, 'Missing, invalid, or expired authentication credentials.'],
    ['HTTP 403 (Forbidden)', statusCodes.http403, 'Authenticated user lacks permission for resource.'],
    ['HTTP 404 (Not Found)', statusCodes.http404, 'Target endpoint or record does not exist.'],
    ['HTTP 500 (Internal Error)', statusCodes.http500, 'Unhandled backend exception or DB error.'],
    ['HTTP 502/503 (Gateway/Unavailable)', statusCodes.http502 + statusCodes.http503, 'Upstream backend overloaded or unreachable.'],
  ].sort((a, b) => b[1] - a[1]);

  const topErr = errEntries[0][1] > 0 ? errEntries[0] : ['None', 0, 'All requests succeeded with expected status codes.'];
  statusCodes.mostFrequentError = topErr[0];
  statusCodes.mostFrequentCause = topErr[2];

  const pgRaw = safeReadJson(args.pg);
  const pgCollected = pgRaw && pgRaw.status === 'COLLECTED' && Array.isArray(pgRaw.samples) && pgRaw.samples.length > 0;
  const pgSamples = pgCollected ? pgRaw.samples : [];

  const dockerRaw = safeReadJson(args.docker);
  const dockerCollected = dockerRaw && dockerRaw.status === 'COLLECTED' && Array.isArray(dockerRaw.samples) && dockerRaw.samples.length > 0;
  const dockerSamples = dockerCollected ? dockerRaw.samples : [];

  const p95Ms = Number(getMetricVal(m, 'http_req_duration', 'p(95)', 0).toFixed(2));
  const p99Ms = Number(getMetricVal(m, 'http_req_duration', 'p(99)', 0).toFixed(2));

  const report = {
    runId: args.runId || `${args.env}-${args.testType}-${new Date().toISOString().replace(/[:.]/g, '-')}`,
    thresholds,
    targets: { targetRps, targetConcurrentUsers },
    userSummary: buildUserSummary(args.traceRows, totalReqs),
    authSummary: {
      loginsSuccess: getMetricVal(m, 'auth_logins_success', 'count', 0),
      loginsFailed: getMetricVal(m, 'auth_logins_failed', 'count', 0),
      tokenRefreshes: getMetricVal(m, 'auth_token_refreshes', 'count', 0),
      refreshFailures: getMetricVal(m, 'auth_refresh_failures', 'count', 0),
      unauthorized401: getMetricVal(m, 'auth_unauthorized_401', 'count', 0),
      forbidden403: getMetricVal(m, 'auth_forbidden_403', 'count', 0),
    },
    rateLimitAnalysis: buildRateLimitAnalysis(args.rateLimitSnapshot, m, statusCodes, actualRps),
    errorSamples: args.errorSamples || [],
    responseSamples: args.responseSamples || [],
    failedRequests: (Array.isArray(args.traceRows) ? args.traceRows : []).filter((x) => x.result === 'FAIL').slice(0, 25),
    testInfo: {
      projectName: 'K6 Load Testing',
      environment: args.env,
      apiName: args.api,
      endpoint: args.endpoint,
      httpMethod: args.method,
      testType: args.testType,
      startTime: args.startTime || new Date(Date.now() - durationSec * 1000).toISOString(),
      endTime: args.endTime || new Date().toISOString(),
      durationSeconds: Number(durationSec.toFixed(1)),
      configuredVUs: args.configuredVUs,
      stages: args.stages,
    },
    throughput: {
      totalRequests: totalReqs,
      successfulRequests: succCount,
      failedRequests: failedCount,
      successRatePercent: succRatePct,
      errorRatePercent: errRatePct,
      actualRps,
      successfulRps,
      failedRps,
      peakRps,
      avgBucketRps,
      rpsAchievementPct,
      assessment: targetRps
        ? `API achieved ${actualRps} RPS (${rpsAchievementPct}% of ${targetRps} RPS target), with ${successfulRps} successful RPS.`
        : `API processed ${actualRps} RPS (${successfulRps} successful RPS, ${failedRps} failed RPS). Set targetRps in thresholds.json or --target-rps to evaluate against a throughput SLA.`,
    },
    concurrency: {
      avgActiveVUs,
      peakActiveVUs,
      peakConcurrentReqs: tsData.peakConcurrentReqs,
      avgConcurrentReqs: tsData.avgConcurrentReqs,
      newConnections,
      connectionReusePct,
      connectionFailures: getMetricVal(m, 'http_errors_connection', 'count', 0),
      connectionTimeouts: getMetricVal(m, 'http_errors_timeout', 'count', 0),
    },
    responseTime: {
      avgMs: Number(getMetricVal(m, 'http_req_duration', 'avg', 0).toFixed(2)),
      minMs: Number(getMetricVal(m, 'http_req_duration', 'min', 0).toFixed(2)),
      maxMs: Number(getMetricVal(m, 'http_req_duration', 'max', 0).toFixed(2)),
      p50Ms: Number(getMetricVal(m, 'http_req_duration', 'med', 0).toFixed(2)),
      p90Ms: Number(getMetricVal(m, 'http_req_duration', 'p(90)', 0).toFixed(2)),
      p95Ms,
      p99Ms,
      avgSuccessMs: m.api_success_duration ? Number(getMetricVal(m, 'api_success_duration', 'avg', 0).toFixed(2)) : null,
      avgFailedMs: m.api_failed_duration ? Number(getMetricVal(m, 'api_failed_duration', 'avg', 0).toFixed(2)) : null,
      dnsLookupAvgMs: Number(getMetricVal(m, 'api_dns_lookup', 'avg', 0).toFixed(2)),
      tcpConnectAvgMs: Number(getMetricVal(m, 'http_req_connecting', 'avg', 0).toFixed(2)),
      tlsHandshakeAvgMs: Number(getMetricVal(m, 'http_req_tls_handshaking', 'avg', 0).toFixed(2)),
      blockedAvgMs: Number(getMetricVal(m, 'http_req_blocked', 'avg', 0).toFixed(2)),
      ttfbAvgMs: Number(getMetricVal(m, 'http_req_waiting', 'avg', 0).toFixed(2)),
      downloadAvgMs: Number(getMetricVal(m, 'http_req_receiving', 'avg', 0).toFixed(2)),
      assessment: p95Ms <= thresholds.api.p95Ms && p99Ms <= thresholds.api.p99Ms
        ? `Response times are within configured thresholds (P95 ${p95Ms} ms <= ${thresholds.api.p95Ms} ms, P99 ${p99Ms} ms <= ${thresholds.api.p99Ms} ms).`
        : `Response times exceeded configured thresholds (P95 ${p95Ms} ms vs ${thresholds.api.p95Ms} ms limit, P99 ${p99Ms} ms vs ${thresholds.api.p99Ms} ms limit).`,
    },
    statusCodes,
    database: pgCollected
      ? {
          status: 'COLLECTED',
          maxConnections: pgSamples[0].max_connections || 0,
          peakConnections: Math.max(...pgSamples.map((s) => s.total_connections || 0)),
          maxActiveConnections: Math.max(...pgSamples.map((s) => s.active_connections || 0)),
          avgIdleConnections: Math.round(pgSamples.reduce((a, s) => a + (s.idle_connections || 0), 0) / pgSamples.length),
          maxConnectionUtilizationPct: Math.max(...pgSamples.map((s) => Number(s.connection_utilization_pct || 0))),
          maxSlowQueries: Math.max(...pgSamples.map((s) => s.slow_queries_active || 0)),
          avgQueryTimeMs: pgSamples[pgSamples.length - 1].avg_query_time_ms,
          blockedQueries: Math.max(...pgSamples.map((s) => s.blocked_locks || 0)),
          deadlocks: pgSamples[pgSamples.length - 1].deadlocks || 0,
        }
      : { status: 'NOT COLLECTED', reason: (pgRaw && pgRaw.lastReason) || 'PostgreSQL monitor not connected or unreachable.' },
    infrastructure: dockerCollected
      ? {
          status: 'COLLECTED',
          backendMaxCpuPct: Math.max(...dockerSamples.map((s) => (s.backend ? s.backend.cpuPercent : 0))),
          backendMaxMemPct: Math.max(...dockerSamples.map((s) => (s.backend ? s.backend.memPercent : 0))),
          dbMaxCpuPct: Math.max(...dockerSamples.map((s) => (s.database ? s.database.cpuPercent : 0))),
          dbMaxMemPct: Math.max(...dockerSamples.map((s) => (s.database ? s.database.memPercent : 0))),
          lastNetIO: (dockerSamples[dockerSamples.length - 1].backend || {}).netIO || 'N/A',
          containerRestarts: Math.max(...dockerSamples.map((s) => (s.backend ? s.backend.restartCount : 0) + (s.database ? s.database.restartCount : 0))),
          healthStatus: (dockerSamples[dockerSamples.length - 1].backend || {}).health || 'unknown',
          resourceLimits: (dockerSamples[dockerSamples.length - 1].backend || {}).memLimitMB ? `${dockerSamples[dockerSamples.length - 1].backend.memLimitMB} MB` : 'Unlimited',
        }
      : { status: 'NOT COLLECTED', reason: (dockerRaw && dockerRaw.lastReason) || 'Docker daemon or target containers not running.' },
    timeSeries: {
      bucketSec: tsData.bucketSec,
      k6: series,
      pg: pgSamples.map((s) => ({ ts: s.timestamp, total_connections: s.total_connections })),
      docker: dockerSamples.map((s) => ({
        ts: s.timestamp,
        backendCpuPct: s.backend ? s.backend.cpuPercent : 0,
        backendMemPct: s.backend ? s.backend.memPercent : 0,
        dbCpuPct: s.database ? s.database.cpuPercent : 0,
        dbMemPct: s.database ? s.database.memPercent : 0,
      })),
    },
  };

  report.verdict = analyzeBottlenecksAndVerdict(report, thresholds);

  const channelDir = args.channel === 'mobile' ? 'mobile' : 'website';
  // Layout: reports/<testType>/<apiName>/<runId>.{html,json,csv}
  const runDir = path.join(
    ROOT_DIR,
    'reports',
    slugForPath(report.testInfo.testType, 'test'),
    slugForPath(report.testInfo.apiName, 'api')
  );
  const htmlPath = path.join(runDir, `${report.runId}.html`);
  const jsonPath = path.join(runDir, `${report.runId}.json`);
  const csvPath = path.join(runDir, `${report.runId}.csv`);
  const latestHtmlPath = path.join(ROOT_DIR, 'reports', 'html', channelDir, 'latest-report.html');

  fs.mkdirSync(runDir, { recursive: true });
  fs.mkdirSync(path.dirname(latestHtmlPath), { recursive: true });

  const htmlContent = buildHtml(report);
  fs.writeFileSync(htmlPath, htmlContent, 'utf8');
  const pdfPath = htmlPath.replace(/\.html$/, '.pdf');
  const pdfResult = renderPdf(htmlPath, pdfPath);
  if (!pdfResult.ok) console.warn(`PDF not created (${pdfResult.reason}); HTML, JSON and CSV are still saved.`);
  fs.writeFileSync(latestHtmlPath, htmlContent, 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

  const csvHeader = 'runId,environment,apiName,testType,totalRequests,successfulRequests,failedRequests,errorRatePct,actualRps,successfulRps,p95Ms,p99Ms,overallResult\n';
  const csvRow = `${report.runId},${report.testInfo.environment},${report.testInfo.apiName},${report.testInfo.testType},${report.throughput.totalRequests},${report.throughput.successfulRequests},${report.throughput.failedRequests},${report.throughput.errorRatePercent},${report.throughput.actualRps},${report.throughput.successfulRps},${report.responseTime.p95Ms},${report.responseTime.p99Ms},${report.verdict.overallResult}\n`;
  fs.writeFileSync(csvPath, csvHeader + csvRow, 'utf8');

  const historyPath = path.join(ROOT_DIR, 'reports', 'history', 'history.json');
  const history = safeReadJson(historyPath) || { runs: [] };
  history.runs.push({
    runId: report.runId,
    channel: channelDir,
    executedAt: report.testInfo.endTime,
    environment: report.testInfo.environment,
    apiName: report.testInfo.apiName,
    testType: report.testInfo.testType,
    totalRequests: report.throughput.totalRequests,
    errorRatePercent: report.throughput.errorRatePercent,
    rps: report.throughput.actualRps,
    avgMs: report.responseTime.avgMs,
    p95Ms: report.responseTime.p95Ms,
    finalResult: report.verdict.overallResult,
    htmlReport: htmlPath,
    jsonReport: jsonPath,
  });
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf8');

  const historyDashboardPath = generateHistoryDashboard(history);

  console.log(`Report generated:\n  HTML:    ${htmlPath}\n  Latest:  ${latestHtmlPath}\n  History: ${historyDashboardPath}\n  JSON:    ${jsonPath}\n  CSV:     ${csvPath}\n  Result:  ${report.verdict.overallResult}`);
}

function generateHistoryDashboard(historyInput) {
  const historyPath = path.join(ROOT_DIR, 'reports', 'history', 'history.json');
  const history = historyInput || safeReadJson(historyPath) || { runs: [] };
  const runs = (history.runs || []).slice().reverse();
  const outPath = path.join(ROOT_DIR, 'reports', 'html', 'history-dashboard.html');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const totalRuns = runs.length;
  const websiteRuns = runs.filter((r) => (r.channel || (r.environment === 'logistic' ? 'mobile' : 'website')) === 'website').length;
  const mobileRuns = runs.filter((r) => (r.channel || (r.environment === 'logistic' ? 'mobile' : 'website')) === 'mobile').length;

  const rowsHtml = runs.map((r) => {
    const ch = r.channel || (r.environment === 'logistic' ? 'mobile' : 'website');
    const relLink = r.htmlReport ? path.relative(path.dirname(outPath), r.htmlReport).replace(/\\/g, '/') : '#';
    return `<tr data-channel="${ch}">
      <td><strong>${r.runId}</strong></td>
      <td>${ch.toUpperCase()}</td>
      <td>${r.environment}</td>
      <td>${r.apiName}</td>
      <td>${String(r.testType || '').toUpperCase()}</td>
      <td>${r.totalRequests}</td>
      <td>${r.errorRatePercent}%</td>
      <td>${r.rps}</td>
      <td>${r.avgMs} ms</td>
      <td>${r.p95Ms} ms</td>
      <td>${badge(r.finalResult)}</td>
      <td><a href="${relLink}" target="_blank">Open Report</a></td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Kanchi School — Unified Test History Dashboard</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f1f5f9; color: #0f172a; margin: 0; padding: 24px; }
  .wrap { max-width: 1320px; margin: 0 auto; }
  .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px 24px; margin-bottom: 18px; }
  h1 { margin: 0 0 6px; font-size: 22px; }
  .muted { color: #475569; font-size: 13px; margin: 0; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin-top: 14px; }
  .kv { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
  .kv .k { font-size: 11px; text-transform: uppercase; color: #475569; }
  .kv .v { font-size: 18px; font-weight: 700; margin-top: 2px; }
  .filters { display: flex; gap: 8px; margin-bottom: 12px; }
  .btn { border: 1px solid #cbd5e1; background: #fff; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 13px; }
  .btn.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #e2e8f0; }
  th { background: #f8fafc; font-size: 11px; text-transform: uppercase; color: #475569; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .b-pass { background: #dcfce7; color: #166534; }
  .b-fail { background: #fee2e2; color: #991b1b; }
  .b-warn { background: #fef3c7; color: #92400e; }
  .b-nc { background: #e2e8f0; color: #475569; }
  a { color: #1d4ed8; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h1>Unified Performance Test History Dashboard</h1>
    <p class="muted">All Website & Mobile test runs in one place (newest first)</p>
    <div class="grid">
      <div class="kv"><div class="k">Total Runs</div><div class="v">${totalRuns}</div></div>
      <div class="kv"><div class="k">Website Runs</div><div class="v">${websiteRuns}</div></div>
      <div class="kv"><div class="k">Mobile Runs</div><div class="v">${mobileRuns}</div></div>
      <div class="kv"><div class="k">Last Updated</div><div class="v" style="font-size:13px;">${new Date().toISOString()}</div></div>
    </div>
  </div>
  <div class="card">
    <div class="filters">
      <button class="btn active" onclick="filterRows('all', this)">All (${totalRuns})</button>
      <button class="btn" onclick="filterRows('website', this)">Website (${websiteRuns})</button>
      <button class="btn" onclick="filterRows('mobile', this)">Mobile (${mobileRuns})</button>
    </div>
    <table>
      <thead><tr><th>Run ID</th><th>Channel</th><th>Env</th><th>API</th><th>Type</th><th>Reqs</th><th>Fail %</th><th>RPS</th><th>Avg</th><th>P95</th><th>Verdict</th><th>Report</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="12">No runs recorded yet.</td></tr>'}</tbody>
    </table>
  </div>
</div>
<script>
function filterRows(ch, btn) {
  document.querySelectorAll('.btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.querySelectorAll('tbody tr[data-channel]').forEach(tr => {
    tr.style.display = (ch === 'all' || tr.dataset.channel === ch) ? '' : 'none';
  });
}
</script>
</body>
</html>`;

  fs.writeFileSync(outPath, html, 'utf8');
  return outPath;
}

if (require.main === module) {
  const args = parseArgs(process.argv);
  if (args.historyOnly) {
    const out = generateHistoryDashboard();
    console.log(`Unified History Dashboard generated: ${out}`);
    process.exit(0);
  }
  generateReport(args).catch((err) => {
    console.error(`Report generation failed: ${err.message}`);
    process.exit(1);
  });
}

module.exports = { generateReport };
