#!/usr/bin/env node
/**
 * Kanchi School Performance Test Orchestrator
 * - Loads .env overrides
 * - Validates safety limits & requires confirmation for high-load / stress / UAT
 * - Starts PostgreSQL & Docker monitors during execution
 * - Runs K6 with summary & time-series export
 * - Automatically generates HTML, JSON, CSV, and History reports
 */
'use strict';

const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');
const readline = require('readline');
const { spawn, spawnSync } = require('child_process');
const { generateReport } = require('../utils/report-generator');

const ROOT_DIR = path.resolve(__dirname, '..');

function loadDotEnv() {
  const candidates = [path.join(ROOT_DIR, '..', '.env'), path.join(ROOT_DIR, '.env')];
  const envPath = candidates.find((p) => fs.existsSync(p));
  if (!envPath) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv) {
  const args = {
    type: 'smoke',
    env: process.env.K6_ENV || 'local',
    api: process.env.K6_API || '',
    url: '',
    spec: '',
    method: 'GET',
    auth: false,
    yes: process.env.CONFIRM_HIGH_LOAD === 'true',
    vus: process.env.K6_VUS || '',
    duration: process.env.K6_DURATION || '',
    once: false,
    perVu: '',
    trace: false,
    targetRps: process.env.TARGET_RPS ? parseFloat(process.env.TARGET_RPS) : null,
    targetVUs: process.env.TARGET_VUS ? parseInt(process.env.TARGET_VUS, 10) : null,
    dbId: process.env.K6_DB_CONNECTION_ID || 'auto',
  };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--type' && argv[i + 1]) args.type = argv[++i];
    else if (argv[i] === '--env' && argv[i + 1]) args.env = argv[++i];
    else if (argv[i] === '--api' && argv[i + 1]) args.api = argv[++i];
    else if (argv[i] === '--url' && argv[i + 1]) args.url = argv[++i];
    else if (argv[i] === '--spec' && argv[i + 1]) args.spec = argv[++i];
    else if (argv[i] === '--method' && argv[i + 1]) args.method = argv[++i];
    else if (argv[i] === '--auth') args.auth = true;
    else if (argv[i] === '--once') args.once = true;
    else if (argv[i] === '--trace') args.trace = true;
    else if (argv[i] === '--per-vu' && argv[i + 1]) args.perVu = argv[++i];
    else if (argv[i] === '--vus' && argv[i + 1]) args.vus = argv[++i];
    else if (argv[i] === '--duration' && argv[i + 1]) args.duration = argv[++i];
    else if (argv[i] === '--target-rps' && argv[i + 1]) args.targetRps = parseFloat(argv[++i]);
    else if (argv[i] === '--target-vus' && argv[i + 1]) args.targetVUs = parseInt(argv[++i], 10);
    else if (argv[i] === '--db-id' && argv[i + 1]) args.dbId = argv[++i];
    else if (argv[i] === '--yes' || argv[i] === '-y') args.yes = true;
  }
  return args;
}

function askConfirmation(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (ans) => {
      rl.close();
      resolve(ans.trim().toLowerCase() === 'y' || ans.trim().toLowerCase() === 'yes');
    });
  });
}

function getPeakVUs(testConfig, args, apiCfg) {
  if (args.once) return args.vus ? parseInt(args.vus, 10) : 1;
  if (args.vus) return parseInt(args.vus, 10);
  if (args.type === 'simultaneous') return 100;
  if (args.type === 'ramp') return 1000;
  if (args.type === 'api' && apiCfg && apiCfg.execution) return apiCfg.execution.vus || 10;
  const sc = testConfig.scenarios[args.type];
  if (!sc) return 10;
  if (sc.stages) return Math.max(...sc.stages.map((s) => s.target || 0));
  return sc.vus || 10;
}

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv);
  if (args.type === 'soak') args.type = 'endurance';
  if (args.type === 'burst' || args.type === 'same-time') args.type = 'simultaneous';

  // Run pre-flight config validation
  const valRes = spawnSync(process.execPath, [path.join(ROOT_DIR, 'scripts', 'validate-config.js')], {
    stdio: 'inherit',
  });
  if (valRes.status !== 0) {
    process.exit(1);
  }

  const testConfig = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'config', 'test-config.json'), 'utf8'));
  const envPath = path.join(ROOT_DIR, 'config', 'environments', `${args.env}.json`);
  if (!fs.existsSync(envPath)) {
    console.error(`Unknown environment: ${args.env}`);
    process.exit(1);
  }
  const envConfig = JSON.parse(fs.readFileSync(envPath, 'utf8'));

  if (envConfig.isProduction || args.env === 'production' || args.env === 'prod') {
    console.error('SAFETY BLOCK: Production load testing is blocked by framework policy.');
    process.exit(1);
  }

  let apiCfg = null;
  let channel = (args.env === 'logistic' || ['mobile-otp', 'send-otp', 'verify-otp'].includes(args.api))
    ? 'mobile'
    : 'website';

  let specObj = null;
  if (args.spec) {
    const absSpec = path.isAbsolute(args.spec) ? args.spec : path.resolve(process.cwd(), args.spec);
    if (!fs.existsSync(absSpec)) {
      console.error(`Dynamic spec file not found: ${absSpec}`);
      process.exit(1);
    }
    specObj = JSON.parse(fs.readFileSync(absSpec, 'utf8').replace(/^\uFEFF/, ''));
    args.spec = absSpec;
    if (specObj.env) args.env = specObj.env;
    if (specObj.testType) args.type = specObj.testType;
    if (specObj.channel) channel = specObj.channel;
  }

  if (args.api === 'mobile-otp') {
    apiCfg = {
      id: 'mobile-otp',
      name: 'Mobile OTP Login Flow (Send + Verify OTP)',
      method: 'POST',
      endpoint: '/auth/send-otp -> /auth/verify-otp',
      execution: { vus: 5, duration: '10s' },
      thresholds: {},
    };
  } else if (args.api) {
    const candidates = [
      path.join(ROOT_DIR, 'config', 'apis', 'website', `${args.api}.json`),
      path.join(ROOT_DIR, 'config', 'apis', 'mobile', `${args.api}.json`),
      path.join(ROOT_DIR, 'config', 'apis', `${args.api}.json`),
    ];
    const apiPath = candidates.find((p) => fs.existsSync(p));
    if (!apiPath) {
      console.error(`Unknown API config: ${args.api}`);
      process.exit(1);
    }
    if (apiPath.includes(`${path.sep}mobile${path.sep}`)) channel = 'mobile';
    apiCfg = JSON.parse(fs.readFileSync(apiPath, 'utf8'));
  }

  const peakVUs = getPeakVUs(testConfig, args, apiCfg);
  const maxAllowed = (testConfig.safety && testConfig.safety.maxAllowedVUs) || 1200;
  if (peakVUs > maxAllowed) {
    console.error(`SAFETY BLOCK: Requested ${peakVUs} VUs exceeds maxAllowedVUs (${maxAllowed}).`);
    process.exit(1);
  }

  const needsConfirm =
    peakVUs > ((testConfig.safety && testConfig.safety.requireConfirmationAboveVUs) || 100) ||
    args.type === 'stress' ||
    envConfig.requireConfirmation;

  if (needsConfirm && !args.yes) {
    const ok = await askConfirmation(
      `Confirm running ${args.type.toUpperCase()} test against "${args.env}" (peak ${peakVUs} VUs)? [y/N]: `
    );
    if (!ok) {
      console.log('Test cancelled by user.');
      process.exit(0);
    }
  }

  const scriptMap = {
    smoke: 'tests/smoke-test.js',
    load: 'tests/load-test.js',
    tiered: 'tests/load-test.js',
    stress: 'tests/stress-test.js',
    spike: 'tests/spike-test.js',
    endurance: 'tests/endurance-test.js',
    api: 'tests/api-test.js',
    ramp: 'tests/api-test.js',
  };
  const useSingleApiRunner = Boolean(args.api || args.url || args.type === 'api' || args.type === 'ramp' || args.type === 'simultaneous');
  const testScript = args.spec
    ? 'tests/dynamic-scenario.js'
    : (useSingleApiRunner ? 'tests/api-test.js' : scriptMap[args.type]);
  if (!testScript) {
    console.error(`Unknown test type: ${args.type}`);
    process.exit(1);
  }

  const targetSlug = args.spec ? (specObj.id || 'dynamic') : (args.api || (args.url ? 'custom-api' : 'all'));
  const runId = `${args.env}-${targetSlug}-${args.type}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const rawDir = path.join(ROOT_DIR, 'reports', 'raw');
  fs.mkdirSync(rawDir, { recursive: true });

  const summaryFile = path.join(rawDir, `${runId}-summary.json`);
  const tsFile = path.join(rawDir, `${runId}-timeseries.json`);
  const pgFile = path.join(rawDir, `${runId}-pg.json`);
  const dockerFile = path.join(rawDir, `${runId}-docker.json`);

  console.log(`Starting K6 ${args.type.toUpperCase()}...`);

  // Start Database monitor in background (uses saved DB connection or psql/Docker)
  const pgMonitorArgs = [
    path.join(ROOT_DIR, 'database', 'postgres-monitor.js'),
    '--env', args.env,
    '--interval', '5000',
    '--out', pgFile,
  ];
  if (args.dbId) pgMonitorArgs.push('--db-id', args.dbId);
  const pgMonitor = args.dbId === 'none'
    ? null
    : spawn(process.execPath, pgMonitorArgs, { stdio: 'ignore' });

  // Start Docker monitor on Windows if enabled
  let dockerMonitor = null;
  if (process.platform === 'win32' && envConfig.docker && envConfig.docker.enabled) {
    dockerMonitor = spawn(
      'powershell',
      ['-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT_DIR, 'monitoring', 'docker-monitor.ps1'), '-OutFile', dockerFile],
      { stdio: 'ignore' }
    );
  }

  const k6Env = Object.assign({}, process.env, {
    K6_ENV: args.env,
  });
  // Route BASE_URL by channel (website vs mobile) from .env when available
  if (channel === 'mobile' && process.env.MOBILE_BASE_URL) {
    k6Env.BASE_URL = process.env.MOBILE_BASE_URL;
  } else if (channel === 'website' && process.env.WEBSITE_BASE_URL && (args.env === 'local' || args.env === 'custom')) {
    k6Env.BASE_URL = process.env.WEBSITE_BASE_URL;
  } else if (args.env !== 'local' && args.env !== 'custom') {
    delete k6Env.BASE_URL;
  }
  if (args.once) {
    k6Env.K6_ONCE = 'true';
    k6Env.K6_EXECUTOR = 'per-vu-iterations';
    k6Env.K6_PER_VU_VUS = args.vus || '1';
    k6Env.K6_PER_VU_ITERS = '1';
  } else if (args.perVu) {
    k6Env.K6_EXECUTOR = 'per-vu-iterations';
    k6Env.K6_PER_VU_VUS = args.vus || String(peakVUs);
    k6Env.K6_PER_VU_ITERS = String(args.perVu);
  }
  if (process.platform === 'win32') {
    let appDataWritable = false;
    if (k6Env.APPDATA) {
      try {
        const probeDir = path.join(k6Env.APPDATA, 'k6');
        fs.mkdirSync(probeDir, { recursive: true });
        const probeFile = path.join(probeDir, `.probe-${process.pid}`);
        fs.writeFileSync(probeFile, '');
        fs.unlinkSync(probeFile);
        appDataWritable = true;
      } catch (_) {}
    }
    if (!appDataWritable) {
      const k6AppData = path.join(rawDir, '.k6-appdata');
      fs.mkdirSync(k6AppData, { recursive: true });
      k6Env.APPDATA = k6AppData;
    }
  }
  if (args.spec) k6Env.K6_DYNAMIC_SPEC = args.spec;
  if (args.api) k6Env.K6_API = args.api;
  if (args.url) {
    k6Env.K6_CUSTOM_URL = args.url;
    k6Env.K6_CUSTOM_METHOD = args.method;
    if (args.auth) k6Env.K6_AUTH_REQUIRED = 'true';
  }
  if (args.trace || args.once || args.perVu || args.type === 'simultaneous' || peakVUs <= 10) {
    k6Env.K6_TRACE = 'true';
    if (!k6Env.K6_TRACE_LIMIT) k6Env.K6_TRACE_LIMIT = '20';
  }
  if (args.type) k6Env.K6_TEST_TYPE = args.type;
  delete k6Env.K6_VUS;
  delete k6Env.K6_DURATION;
  if (args.vus && !args.once && !args.perVu) k6Env.K6_OPT_VUS = String(args.vus);
  if (args.type === 'simultaneous' && !k6Env.K6_OPT_VUS) k6Env.K6_OPT_VUS = String(peakVUs);
  k6Env.K6_TOTAL_VUS = String(peakVUs);
  if (args.type === 'simultaneous' || args.perVu || args.once) {
    k6Env.K6_NO_DUPLICATE = 'true';
  }
  if (args.duration) {
    const rawDur = String(args.duration).trim();
    k6Env.K6_OPT_DURATION = /^\d+$/.test(rawDur) ? `${rawDur}s` : rawDur;
  }

  if (!k6Env.K6_RL_COORDINATOR) {
    const coordPort = parseInt(process.env.UI_API_PORT || '4000', 10);
    try {
      const coordReachable = await new Promise((resolve) => {
        const s = net.createConnection({ host: '127.0.0.1', port: coordPort });
        s.setTimeout(300);
        s.once('connect', () => { s.end(); resolve(true); });
        s.once('error', () => resolve(false));
        s.once('timeout', () => { s.destroy(); resolve(false); });
      });
      if (coordReachable) {
        k6Env.K6_RL_COORDINATOR = `http://127.0.0.1:${coordPort}/api/ratelimit`;
      }
    } catch (_) {}
  }

  const resolvedBaseUrl = (
    k6Env.BASE_URL ||
    (args.env === 'custom' && k6Env.CUSTOM_BASE_URL) ||
    envConfig.baseUrl ||
    ''
  ).replace(/\/+$/, '');
  const displayEndpoint = specObj
    ? (specObj.steps && specObj.steps.length > 1
        ? (specObj.independentSteps ? `${specObj.steps.length} APIs (${specObj.steps.map((s) => s.method + ' ' + s.url).join(', ')})` : `${specObj.steps.length}-Step Dynamic Flow (${specObj.steps.map((s) => s.method + ' ' + s.url).join(' -> ')})`)
        : ((specObj.steps && specObj.steps[0] && specObj.steps[0].url) || '/'))
    : (apiCfg ? apiCfg.endpoint : (args.url || '/api/*'));
  const displayUrl = /^https?:\/\//i.test(displayEndpoint) || (specObj && specObj.steps && specObj.steps.length > 1)
    ? displayEndpoint
    : `${resolvedBaseUrl}${displayEndpoint}`;

  let displayPayload = 'None (GET/No Body)';
  const rawPayloadSource = (specObj && specObj.steps && specObj.steps[0] && specObj.steps[0].payload) || (apiCfg && apiCfg.payload);
  if (rawPayloadSource && typeof rawPayloadSource === 'object') {
    const rawPayload = JSON.parse(JSON.stringify(rawPayloadSource));
    for (const k of Object.keys(rawPayload)) {
      if (typeof rawPayload[k] === 'string') {
        rawPayload[k] = rawPayload[k].replace(/\$\{([A-Z0-9_]+)\}/g, (_, key) => k6Env[key] || '');
      }
      if (/password|token|secret|otp/i.test(k)) {
        rawPayload[k] = '[REDACTED]';
      }
    }
    displayPayload = JSON.stringify(rawPayload);
  }

  console.log(`\n======================================================================`);
  console.log(`  Channel   : ${channel.toUpperCase()} (${args.env})`);
  console.log(`  Test Type : ${args.type.toUpperCase()} | Peak VUs: ${peakVUs} | Run ID: ${runId}`);
  console.log(`  Target URL: ${(specObj ? (specObj.steps[0]?.method || 'FLOW') : (apiCfg ? apiCfg.method : (args.url ? args.method : 'MIXED')))} ${displayUrl}`);
  console.log(`  Payload   : ${displayPayload}`);
  console.log(`======================================================================`);

  if (process.env.SKIP_PREFLIGHT !== 'true' && /^https?:\/\//i.test(displayUrl)) {
    try {
      const u = new URL(displayUrl);
      const hostname = u.hostname;
      const port = Number(u.port) || (u.protocol === 'https:' ? 443 : 80);

      await dns.lookup(hostname);

      await new Promise((resolve, reject) => {
        const sock = net.createConnection({ host: hostname, port });
        const timer = setTimeout(() => {
          sock.destroy();
          reject(new Error(`TCP connection timed out after 4000ms (${hostname}:${port})`));
        }, 4000);
        sock.once('connect', () => {
          clearTimeout(timer);
          sock.end();
          resolve();
        });
        sock.once('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      console.log(`[PREFLIGHT OK] Target reachable: ${hostname}:${port}`);
    } catch (preErr) {
      console.error(`\n[PREFLIGHT FAIL] Cannot connect to target API: ${displayUrl}`);
      console.error(`[PREFLIGHT FAIL] Reason: ${preErr.code ? `${preErr.code} — ` : ''}${preErr.message}`);
      console.error(`[PREFLIGHT FAIL] Aborting before launching K6 so you don't wait for a failed run.`);
      console.error(`[PREFLIGHT FAIL] Verify the domain/URL, VPN, or server status (set SKIP_PREFLIGHT=true to bypass).\n`);
      process.exit(1);
    }
  }

  const startMs = Date.now();
  const startTimeIso = new Date(startMs).toISOString();
  const k6Args = [
    'run',
    path.join(ROOT_DIR, testScript),
    '--summary-export', summaryFile,
    '--summary-trend-stats', 'avg,min,med,max,p(90),p(95),p(99)',
    '--out', `json=${tsFile}`,
  ];

  const errorSamples = [];
  const responseSamples = [];
  const traceRows = [];
  let liveTotal = 0;
  let liveFailed = 0;
  let liveSumMs = 0;
  const liveRecentDurations = [];
  let liveStartTs = 0;
  const liveBuckets = new Map();
  let lastFlushedSec = -1;

  const computePct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)] : 0);

  const emitLiveStats = (force = false) => {
    if (!liveTotal) return;
    const sortedAll = [...liveRecentDurations].sort((a, b) => a - b);
    const avgMs = Math.round(liveSumMs / liveTotal);
    const p95Ms = Math.round(computePct(sortedAll, 0.95));
    const secs = [...liveBuckets.keys()].sort((a, b) => a - b);
    const latestSec = secs.length ? secs[secs.length - 1] : 0;
    const targetSec = force ? latestSec : (secs.length > 1 ? secs[secs.length - 2] : latestSec);
    let point = null;
    if (targetSec !== undefined && (force || targetSec > lastFlushedSec)) {
      const b = liveBuckets.get(targetSec);
      if (b) {
        lastFlushedSec = targetSec;
        const sDur = [...b.durations].sort((a, b) => a - b);
        point = {
          second: `${b.sec}s`,
          rps: b.count,
          successRps: b.success,
          failedRps: b.failed,
          http429: b.http429,
          http500: b.http500,
          avgMs: sDur.length ? Math.round(sDur.reduce((x, y) => x + y, 0) / sDur.length) : 0,
          p95Ms: Math.round(computePct(sDur, 0.95)),
          p99Ms: Math.round(computePct(sDur, 0.99)),
        };
        if (liveBuckets.size > 5) {
          for (const k of secs) {
            if (k < targetSec - 2) liveBuckets.delete(k);
          }
        }
      }
    }
    console.log(`[K6_STATS] ${JSON.stringify({ total: liveTotal, failed: liveFailed, avgMs, p95Ms, point })}`);
  };

  const statsTimer = setInterval(() => emitLiveStats(false), 1000);

  const handleStderrLine = (l) => {
    if (!l) return;
    if (l.includes('[K6_RESP_SAMPLE]')) {
      const idx = l.indexOf('[K6_RESP_SAMPLE]');
      try {
        let raw = l.slice(idx + '[K6_RESP_SAMPLE]'.length).trim();
        const srcIdx = raw.lastIndexOf('" source=');
        if (srcIdx !== -1) raw = raw.slice(0, srcIdx);
        if (raw.includes('\\"')) raw = raw.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        if (responseSamples.length < 12) responseSamples.push(JSON.parse(raw));
      } catch (_) {}
      return;
    }
    if (l.includes('[K6_TRACE]')) {
      const idx = l.indexOf('[K6_TRACE]');
      try {
        let raw = l.slice(idx + '[K6_TRACE]'.length).trim();
        const srcIdx = raw.lastIndexOf('" source=');
        if (srcIdx !== -1) raw = raw.slice(0, srcIdx);
        if (raw.includes('\\"')) raw = raw.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        const parsedTrace = JSON.parse(raw);

        liveTotal += 1;
        const dur = Number(parsedTrace.durationMs) || 0;
        liveSumMs += dur;
        if (parsedTrace.result !== 'PASS') liveFailed += 1;
        liveRecentDurations.push(dur);
        if (liveRecentDurations.length > 2000) liveRecentDurations.shift();

        const ts = Number(parsedTrace.ts) || Date.now();
        if (!liveStartTs) liveStartTs = ts;
        const sec = Math.max(0, Math.floor((ts - liveStartTs) / 1000));
        const b = liveBuckets.get(sec) || { sec, count: 0, success: 0, failed: 0, http429: 0, http500: 0, durations: [] };
        b.count += 1;
        if (parsedTrace.result === 'PASS') b.success += 1;
        else b.failed += 1;
        if (Number(parsedTrace.status) === 429) b.http429 += 1;
        if (Number(parsedTrace.status) >= 500) b.http500 += 1;
        b.durations.push(dur);
        liveBuckets.set(sec, b);

        if (traceRows.length < 2000) {
          traceRows.push(parsedTrace);
          console.log(`[K6_TRACE] ${JSON.stringify(parsedTrace)}`);
        }
      } catch (_) {}
      return;
    }
    process.stderr.write(l + '\n');
    const idx = l.indexOf('[K6_ERR_SAMPLE]');
    if (idx !== -1) {
      try {
        const jsonStr = l.slice(idx + '[K6_ERR_SAMPLE]'.length).trim();
        const parsed = JSON.parse(jsonStr);
        if (errorSamples.length < 10) errorSamples.push(parsed);
      } catch (_) {}
    }
  };

  const k6ExitCode = await new Promise((resolve) => {
    const k6Child = spawn('k6', k6Args, { env: k6Env, stdio: ['inherit', 'inherit', 'pipe'] });
    let stderrBuf = '';
    k6Child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const lines = stderrBuf.split(/\r?\n/);
      stderrBuf = lines.pop() || '';
      for (const l of lines) handleStderrLine(l);
    });
    k6Child.on('error', (err) => {
      console.error(`[K6 SPAWN ERROR] ${err.code || ''} ${err.message}`);
      resolve(1);
    });
    k6Child.on('close', (code) => {
      if (stderrBuf.trim()) handleStderrLine(stderrBuf.trim());
      clearInterval(statsTimer);
      emitLiveStats(true);
      resolve(code ?? 0);
    });
  });

  const endMs = Date.now();
  const endTimeIso = new Date(endMs).toISOString();
  const durationSec = (endMs - startMs) / 1000;

  if (traceRows.length > 0) {
    const previewRows = traceRows.slice(0, 150);
    console.log(`\n=== Request & Response Trace Table (showing ${previewRows.length} of ${traceRows.length} captured traces) ===`);
    console.table(previewRows.map((r) => ({
      VU: r.vu,
      Iter: r.iter,
      Channel: r.channel || channel.toUpperCase(),
      'Account / ID': r.account,
      Method: r.method,
      URL: r.url || r.endpoint,
      Status: r.status,
      'Time (ms)': r.durationMs,
      Result: r.result,
      Response: r.response,
    })));
    const passCount = traceRows.filter((r) => r.result === 'PASS').length;
    const rl429Count = traceRows.filter((r) => Number(r.status) === 429).length;
    const err500Count = traceRows.filter((r) => Number(r.status) >= 500).length;
    const netErrCount = traceRows.filter((r) => Number(r.status) === 0).length;
    const otherFailCount = traceRows.length - passCount - rl429Count - err500Count - netErrCount;
    console.log(`\n[RESULT SUMMARY] Traced: ${traceRows.length} | PASS: ${passCount} | Rate Limited (429): ${rl429Count} | Server Error (5xx): ${err500Count} | Network/Timeout: ${netErrCount}${otherFailCount > 0 ? ` | Other Fail: ${otherFailCount}` : ''}`);
    if (rl429Count > 0) {
      console.log(`[RATE LIMIT NOTICE] ${rl429Count} requests were rejected with HTTP 429 (Too Many Requests). Switch Strategy to "Respect Server Rate Limits" and set Max Reqs=${passCount > 0 ? passCount : 30} / Window=60s to pace requests within server limits.`);
    }
    const firstFail = traceRows.find((r) => r.result === 'FAIL');
    if (firstFail) {
      console.log(`\n[STOPPED / FAILED AT] VU=${firstFail.vu} | Account="${firstFail.account}" | ${firstFail.method} ${firstFail.url || firstFail.endpoint} | Status=${firstFail.status} | Response="${firstFail.response}"\n`);
    } else {
      console.log(`\n[ALL PASSED] ${traceRows.length} traced requests succeeded.\n`);
    }
    const otpCounts = {};
    for (const r of traceRows) {
      const targetUrl = r.url || r.endpoint || '';
      if (targetUrl.includes('send-otp') && r.status === 200) {
        otpCounts[r.account] = (otpCounts[r.account] || 0) + 1;
      }
    }
    const repeatedOtp = Object.entries(otpCounts).filter(([, c]) => c > 2);
    if (repeatedOtp.length > 0) {
      console.log(`[OTP NOTE] ${repeatedOtp.map(([m, c]) => `${m} (${c} HTTP 200s)`).join(', ')} — HTTP 200 means the API accepted the request, but SMS gateways/backends deduplicate or rate-limit actual SMS delivery to 1–2 OTPs per mobile number. Use --once for 1 real OTP or multi-VU with users.csv for distinct numbers.\n`);
    }
  }

  try { pgMonitor.kill(); } catch (_) {}
  if (dockerMonitor) {
    try { dockerMonitor.kill(); } catch (_) {}
  }

  const scObj = testConfig.scenarios[args.type] || null;
  const stagesInfo = scObj && scObj.stages ? scObj.stages : (apiCfg && apiCfg.execution ? [{ target: peakVUs, duration: args.duration || apiCfg.execution.duration }] : null);

  let rateLimitSnapshot = null;
  if (k6Env.K6_RL_COORDINATOR) {
    try {
      const rlResp = await fetch(`${k6Env.K6_RL_COORDINATOR}/live`);
      if (rlResp.ok) rateLimitSnapshot = await rlResp.json();
    } catch (_) {}
  }

  if (fs.existsSync(summaryFile)) {
    await generateReport({
      summary: summaryFile,
      timeseries: tsFile,
      pg: pgFile,
      docker: dockerFile,
      env: args.env,
      testType: args.type,
      api: specObj ? (specObj.name || 'Dynamic Scenario') : (apiCfg ? apiCfg.name : (args.url ? `Custom API (${args.method} ${args.url})` : 'All Configured APIs')),
      endpoint: specObj ? displayEndpoint : (apiCfg ? apiCfg.endpoint : (args.url || '/api/*')),
      method: specObj ? (specObj.steps && specObj.steps.length > 1 ? 'FLOW' : (specObj.steps?.[0]?.method || 'MIXED')) : (apiCfg ? apiCfg.method : (args.url ? args.method : 'MIXED')),
      configuredVUs: peakVUs,
      durationSec,
      startTime: startTimeIso,
      endTime: endTimeIso,
      stages: stagesInfo,
      targetRps: args.targetRps !== null ? args.targetRps : (apiCfg && apiCfg.thresholds ? apiCfg.thresholds.targetRps : null),
      targetConcurrentUsers: args.targetVUs !== null ? args.targetVUs : (apiCfg && apiCfg.thresholds ? apiCfg.thresholds.targetConcurrentUsers : null),
      errorSamples,
      responseSamples,
      traceRows,
      rateLimitSnapshot,
      rlStrategy: k6Env.K6_RL_STRATEGY || (k6Env.K6_RL_PROTECTION === 'true' ? 'respect' : 'observe'),
      channel,
      runId,
      demo: false,
    });
  } else {
    console.error('K6 did not produce a summary file; skipping report generation.');
  }

  process.exit(k6ExitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
