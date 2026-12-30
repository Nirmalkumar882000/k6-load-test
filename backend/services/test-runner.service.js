'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { safeReadJson } = require('../utils/http.util');

const ROOT_DIR = path.resolve(__dirname, '..', '..', 'load-testing');

let activeRun = null;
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

function getActiveStatus() {
  return activeRun ? { status: activeRun.status } : null;
}

// Builds the run-test.js command + environment for one k6 run. `dynamicSpec` overrides body.dynamicSpec.
function buildRun(body, dynamicSpec) {
  const cmdArgs = [path.join(ROOT_DIR, 'scripts', 'run-test.js'), '--yes'];
  if (dynamicSpec && Array.isArray(dynamicSpec.steps) && dynamicSpec.steps.length > 0) {
    const rawDir = path.join(ROOT_DIR, 'reports', 'raw');
    fs.mkdirSync(rawDir, { recursive: true });
    const specFile = path.join(rawDir, `dynamic-spec-${Date.now()}-${Math.floor(Math.random() * 1e6)}.json`);
    fs.writeFileSync(specFile, JSON.stringify(dynamicSpec, null, 2), 'utf8');
    cmdArgs.push('--spec', specFile);
  } else {
    if (body.testType) cmdArgs.push('--type', body.testType);
    if (body.env) cmdArgs.push('--env', body.env);
    if (body.apiId) cmdArgs.push('--api', body.apiId);
    if (body.url) cmdArgs.push('--url', body.url);
    if (body.method) cmdArgs.push('--method', body.method);
    if (body.authRequired) cmdArgs.push('--auth');
  }
  if (body.executionMode === 'once') cmdArgs.push('--once');
  else if (body.executionMode === 'per-vu') cmdArgs.push('--per-vu', String(body.iterationsPerVu || 1));
  if (body.vus) cmdArgs.push('--vus', String(body.vus));
  if (body.duration) cmdArgs.push('--duration', body.duration);
  if (body.targetRps) cmdArgs.push('--target-rps', String(body.targetRps));
  if (body.targetVUs) cmdArgs.push('--target-vus', String(body.targetVUs));
  if (body.dbConnectionId) cmdArgs.push('--db-id', String(body.dbConnectionId));
  if (body.trace) cmdArgs.push('--trace');

  const childEnv = Object.assign({}, process.env, { CONFIRM_HIGH_LOAD: 'true' });
  if (body.bearerToken) childEnv.API_BEARER_TOKEN = body.bearerToken;
  if (body.cookieHeader) childEnv.API_COOKIE = body.cookieHeader;
  if (body.baseUrlOverride) childEnv.BASE_URL = body.baseUrlOverride;
  if (body.rateLimitStrategy) childEnv.K6_RL_STRATEGY = String(body.rateLimitStrategy);
  if (body.rateLimitProtection !== undefined) childEnv.K6_RL_PROTECTION = body.rateLimitProtection ? 'true' : 'false';
  if (body.rateLimitMaxRetries !== undefined) childEnv.K6_RL_MAX_RETRIES = String(body.rateLimitMaxRetries);
  return { cmdArgs, childEnv };
}

// Spawns one k6 run and streams its output to the connected clients.
function spawnRun(body, dynamicSpec) {
  const { cmdArgs, childEnv } = buildRun(body, dynamicSpec);
  const proc = spawn(process.execPath, cmdArgs, { env: childEnv });
  const handleLine = (chunk) => {
    const text = chunk.toString('utf8');
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      activeRun.logs.push(line);
      broadcast('log', { line });
    }
  };
  proc.stdout.on('data', handleLine);
  proc.stderr.on('data', handleLine);
  return proc;
}

function latestHistoryRun() {
  const history = safeReadJson(path.join(ROOT_DIR, 'reports', 'history', 'history.json')) || { runs: [] };
  return history.runs.length ? history.runs[history.runs.length - 1] : null;
}

function startK6Run(body) {
  if (activeRun && activeRun.status === 'running') {
    const err = new Error('A test is already running. Stop it first.');
    err.statusCode = 409;
    throw err;
  }

  const spec = body.dynamicSpec;
  const hasSteps = spec && Array.isArray(spec.steps) && spec.steps.length > 0;

  // "Multiple APIs": every API is tested on its own, one after the other, so each one gets its own report.
  if (hasSteps && spec.independentSteps === true && spec.steps.length > 1) {
    const steps = spec.steps;
    activeRun = { proc: null, status: 'running', logs: [], cancelled: false };
    broadcast('status', { status: 'running' });
    let index = 0;
    let lastExit = 0;
    const next = () => {
      if (activeRun.cancelled || index >= steps.length) {
        activeRun.status = 'completed';
        broadcast('done', { exitCode: lastExit, latestRun: latestHistoryRun() });
        return;
      }
      const step = steps[index];
      index += 1;
      const label = step.name || `${step.method || 'GET'} ${step.url}`;
      const banner = `===== API ${index} of ${steps.length}: ${label} =====`;
      activeRun.logs.push(banner);
      broadcast('log', { line: banner });
      const stepSpec = Object.assign({}, spec, { name: label, steps: [step] });
      const proc = spawnRun(body, stepSpec);
      activeRun.proc = proc;
      proc.on('close', (code) => {
        if (code) lastExit = code;
        next();
      });
    };
    next();
    return { ok: true, status: 'running' };
  }

  const proc = spawnRun(body, hasSteps ? spec : null);
  activeRun = { proc, status: 'running', logs: [] };
  broadcast('status', { status: 'running' });

  proc.on('close', (code) => {
    activeRun.status = 'completed';
    broadcast('done', { exitCode: code, latestRun: latestHistoryRun() });
  });

  return { ok: true, status: 'running' };
}

function stopK6Run() {
  if (activeRun && activeRun.proc && activeRun.status === 'running') {
    activeRun.cancelled = true; // stops the remaining APIs of a "Multiple APIs" run
    try { activeRun.proc.kill('SIGTERM'); } catch (_) {}
    activeRun.status = 'stopped';
    broadcast('status', { status: 'stopped' });
    return { ok: true, status: 'stopped' };
  }
  return { ok: true, status: 'idle' };
}

module.exports = {
  registerSseClient,
  getActiveStatus,
  startK6Run,
  stopK6Run,
};
