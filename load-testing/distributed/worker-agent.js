#!/usr/bin/env node
/**
 * Distributed K6 Worker Execution Agent
 * Runs on independent Linux VPS / Docker / local machines.
 * - Detects and reports actual verified public egress IP
 * - Reports CPU, RAM, cores, k6 version via authenticated heartbeat
 * - Executes assigned k6 workload + partitioned CSV slice on synchronized start
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

let cachedEgressIp = null;
let lastEgressCheckMs = 0;

async function detectPublicEgressIp() {
  const now = Date.now();
  if (cachedEgressIp && now - lastEgressCheckMs < 60000) {
    return cachedEgressIp;
  }
  const endpoints = ['https://api.ipify.org?format=json', 'https://ifconfig.me/ip'];
  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) continue;
      const text = (await res.text()).trim();
      const ip = url.includes('ipify') ? (JSON.parse(text).ip || '') : text;
      if (ip && /^[0-9a-fA-F.:]+$/.test(ip)) {
        cachedEgressIp = ip;
        lastEgressCheckMs = now;
        return cachedEgressIp;
      }
    } catch (_) {
    } finally {
      clearTimeout(timer);
    }
  }
  return cachedEgressIp || null;
}

function parseArgs(argv) {
  const args = {
    port: parseInt(process.env.WORKER_PORT || '4100', 10),
    orchestrator: (process.env.ORCHESTRATOR_URL || 'http://127.0.0.1:4000').replace(/\/+$/, ''),
    id: process.env.WORKER_ID || `wrk-${os.hostname().toLowerCase().replace(/[^a-z0-9-]/g, '-')}`,
    name: process.env.WORKER_NAME || os.hostname(),
    publicIp: process.env.WORKER_PUBLIC_IP || '127.0.0.1',
    privateIp: process.env.WORKER_PRIVATE_IP || '',
    agentUrl: process.env.WORKER_AGENT_URL || '',
    token: process.env.WORKER_TOKEN || '',
    maxVUs: parseInt(process.env.WORKER_MAX_VUS || '500', 10),
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1]) args.port = parseInt(argv[++i], 10);
    else if (argv[i] === '--orchestrator' && argv[i + 1]) args.orchestrator = argv[++i].replace(/\/+$/, '');
    else if (argv[i] === '--id' && argv[i + 1]) args.id = argv[++i];
    else if (argv[i] === '--name' && argv[i + 1]) args.name = argv[++i];
    else if (argv[i] === '--public-ip' && argv[i + 1]) args.publicIp = argv[++i];
    else if (argv[i] === '--private-ip' && argv[i + 1]) args.privateIp = argv[++i];
    else if (argv[i] === '--agent-url' && argv[i + 1]) args.agentUrl = argv[++i].replace(/\/+$/, '');
    else if (argv[i] === '--token' && argv[i + 1]) args.token = argv[++i];
    else if (argv[i] === '--max-vus' && argv[i + 1]) args.maxVUs = parseInt(argv[++i], 10);
  }
  if (!args.agentUrl) args.agentUrl = `http://127.0.0.1:${args.port}`;
  return args;
}

function getCpuUsagePct() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    for (const t of Object.values(c.times)) total += t;
    idle += c.times.idle;
  }
  return total > 0 ? Number((((total - idle) * 100) / total).toFixed(1)) : 0;
}

function getRamUsagePct() {
  const tot = os.totalmem();
  const free = os.freemem();
  return tot > 0 ? Number((((tot - free) * 100) / tot).toFixed(1)) : 0;
}

function getK6Version() {
  try {
    return execFileSync('k6', ['version'], { encoding: 'utf8', timeout: 3000 }).trim();
  } catch (_) {
    return 'not-installed';
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

async function postOrchestrator(url, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`[Worker Agent] POST ${url} failed (${res.status}): ${data.error || 'unknown error'}`);
  }
  return data;
}

async function main() {
  const cfg = parseArgs(process.argv);
  const k6Version = getK6Version();
  const workDir = path.join(os.tmpdir(), 'k6-distributed-agent', cfg.id);
  fs.mkdirSync(workDir, { recursive: true });

  let preparedJob = null;
  let activeProc = null;

  async function sendHeartbeat() {
    if (!cfg.token) return;
    try {
      const verifiedEgressIp = await detectPublicEgressIp();
      await postOrchestrator(
        `${cfg.orchestrator}/api/distributed/workers/heartbeat`,
        {
          workerId: cfg.id,
          publicIp: cfg.publicIp,
          verifiedEgressIp,
          privateIp: cfg.privateIp,
          hostname: os.hostname(),
          agentUrl: cfg.agentUrl,
          cpuUsage: getCpuUsagePct(),
          ramUsage: getRamUsagePct(),
          cpuCores: os.cpus().length,
          k6Version,
          assignedVUs: preparedJob ? preparedJob.vus : 0,
          busy: Boolean(activeProc),
        },
        cfg.token
      );
    } catch (_) {}
  }

  function startPreparedJob(job) {
    const startMs = Date.now();
    const k6Env = Object.assign({}, process.env, {
      K6_ENV: job.spec.env || 'local',
      K6_DYNAMIC_SPEC: job.specFile,
      K6_USERS_CSV: job.csvFile,
      K6_TEST_TYPE: job.testScenario || 'load',
      K6_OPT_VUS: String(job.vus),
      K6_TOTAL_VUS: String(job.vus),
      K6_OPT_DURATION: String(job.duration),
      K6_RL_STRATEGY: String(job.rateLimitStrategy || 'observe'),
      K6_EXECUTION_SEGMENT: String(job.segmentSpec || ''),
      K6_NO_DUPLICATE: job.noDuplicate ? 'true' : 'false',
      K6_TRACE: 'true',
    });

    const stats = {
      activeVUs: job.vus,
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      http429: 0,
      http500: 0,
      http502: 0,
      http503: 0,
      http504: 0,
      sumMs: 0,
      durations: [],
    };

    const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.ceil(p * arr.length) - 1)] : 0);
    const snapshotMetrics = () => {
      const sorted = [...stats.durations].sort((a, b) => a - b);
      const elapsedSec = Math.max(1, (Date.now() - startMs) / 1000);
      return {
        activeVUs: activeProc ? job.vus : 0,
        totalRequests: stats.totalRequests,
        successfulRequests: stats.successfulRequests,
        failedRequests: stats.failedRequests,
        http429: stats.http429,
        http500: stats.http500,
        http502: stats.http502,
        http503: stats.http503,
        http504: stats.http504,
        avgMs: stats.totalRequests ? Number((stats.sumMs / stats.totalRequests).toFixed(2)) : 0,
        p90Ms: Number(pct(sorted, 0.90).toFixed(2)),
        p95Ms: Number(pct(sorted, 0.95).toFixed(2)),
        p99Ms: Number(pct(sorted, 0.99).toFixed(2)),
        durationsSample: stats.durations.slice(-400),
        rps: Number((stats.totalRequests / elapsedSec).toFixed(2)),
        cpuUsage: getCpuUsagePct(),
        ramUsage: getRamUsagePct(),
      };
    };

    const k6Script = path.join(ROOT_DIR, 'load-testing', 'tests', 'dynamic-scenario.js');
    const summaryFile = path.join(workDir, `${job.runId}-summary.json`);
    const child = spawn('k6', ['run', k6Script, '--summary-export', summaryFile], {
      env: k6Env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    activeProc = child;

    let buf = '';
    const handleLine = (line) => {
      if (!line.includes('[K6_TRACE]')) return;
      try {
        let raw = line.slice(line.indexOf('[K6_TRACE]') + 10).trim();
        const srcIdx = raw.lastIndexOf('" source=');
        if (srcIdx !== -1) raw = raw.slice(0, srcIdx);
        if (raw.includes('\\"')) raw = raw.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        const tr = JSON.parse(raw);
        stats.totalRequests += 1;
        const dur = Number(tr.durationMs) || 0;
        stats.sumMs += dur;
        stats.durations.push(dur);
        if (stats.durations.length > 2000) stats.durations.shift();
        if (tr.result === 'PASS') stats.successfulRequests += 1;
        else stats.failedRequests += 1;
        const st = Number(tr.status);
        if (st === 429) stats.http429 += 1;
        if (st === 500) stats.http500 += 1;
        if (st === 502) stats.http502 += 1;
        if (st === 503) stats.http503 += 1;
        if (st === 504) stats.http504 += 1;
      } catch (_) {}
    };

    child.stderr.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      lines.forEach(handleLine);
    });

    const metricsTimer = setInterval(() => {
      postOrchestrator(
        `${job.orchestratorUrl}/api/distributed/runs/${encodeURIComponent(job.runId)}/metrics`,
        { workerId: cfg.id, metrics: snapshotMetrics() },
        job.executionToken
      ).catch(() => {});
    }, 1000);

    child.on('close', (code) => {
      clearInterval(metricsTimer);
      if (buf.trim()) handleLine(buf.trim());
      activeProc = null;
      const finalMetrics = snapshotMetrics();
      postOrchestrator(
        `${job.orchestratorUrl}/api/distributed/runs/${encodeURIComponent(job.runId)}/complete`,
        {
          workerId: cfg.id,
          failed: code !== 0 && stats.totalRequests === 0,
          error: code !== 0 && stats.totalRequests === 0 ? `k6 exited with code ${code}` : null,
          metrics: finalMetrics,
        },
        job.executionToken
      ).catch(() => {});
      preparedJob = null;
    });
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/agent/health') {
        const verifiedEgressIp = await detectPublicEgressIp();
        return sendJson(res, 200, {
          ok: true,
          workerId: cfg.id,
          workerName: cfg.name,
          hostname: os.hostname(),
          verifiedEgressIp,
          cpuUsage: getCpuUsagePct(),
          ramUsage: getRamUsagePct(),
          cpuCores: os.cpus().length,
          k6Version,
          busy: Boolean(activeProc),
        });
      }
      if (req.method === 'POST' && req.url === '/agent/prepare') {
        if (activeProc) return sendJson(res, 409, { error: 'Worker is currently busy running another test.' });
        const body = await readJsonBody(req);
        const csvFile = path.join(workDir, `${body.runId}-users.csv`);
        const specFile = path.join(workDir, `${body.runId}-spec.json`);
        fs.writeFileSync(csvFile, body.csvContent || '', 'utf8');
        fs.writeFileSync(specFile, JSON.stringify(body.spec, null, 2), 'utf8');
        preparedJob = {
          runId: body.runId,
          executionToken: body.executionToken,
          orchestratorUrl: body.orchestratorUrl,
          vus: body.vus,
          duration: body.duration,
          testScenario: body.testScenario,
          rateLimitStrategy: body.rateLimitStrategy,
          segmentSpec: body.segmentSpec,
          noDuplicate: body.noDuplicate,
          csvFile,
          specFile,
          spec: body.spec,
        };
        return sendJson(res, 200, { ok: true, status: 'READY', workerId: cfg.id });
      }
      if (req.method === 'POST' && req.url === '/agent/start') {
        const body = await readJsonBody(req);
        if (!preparedJob || preparedJob.runId !== body.runId) {
          return sendJson(res, 404, { error: 'Prepared job not found for this runId' });
        }
        const delayMs = Math.max(0, Number(body.coordinatedStartAt || 0) - Date.now());
        const jobToRun = preparedJob;
        setTimeout(() => startPreparedJob(jobToRun), delayMs);
        return sendJson(res, 200, { ok: true, scheduledInMs: delayMs });
      }
      if (req.method === 'POST' && req.url === '/agent/stop') {
        if (activeProc) {
          try { activeProc.kill('SIGTERM'); } catch (_) {}
          activeProc = null;
        }
        preparedJob = null;
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 404, { error: 'Agent route not found' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  });

  server.listen(cfg.port, () => {
    console.log(`[Worker Agent] ${cfg.name} (${cfg.id}) listening on ${cfg.agentUrl} | Configured IP: ${cfg.publicIp} | k6: ${k6Version}`);
    sendHeartbeat();
    setInterval(sendHeartbeat, 5000);
  });
}

main();
