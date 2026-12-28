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

function startK6Run(body) {
  if (activeRun && activeRun.status === 'running') {
    const err = new Error('A test is already running. Stop it first.');
    err.statusCode = 409;
    throw err;
  }

  const cmdArgs = [path.join(ROOT_DIR, 'scripts', 'run-test.js'), '--yes'];
  if (body.dynamicSpec && Array.isArray(body.dynamicSpec.steps) && body.dynamicSpec.steps.length > 0) {
    const rawDir = path.join(ROOT_DIR, 'reports', 'raw');
    fs.mkdirSync(rawDir, { recursive: true });
    const specFile = path.join(rawDir, `dynamic-spec-${Date.now()}.json`);
    fs.writeFileSync(specFile, JSON.stringify(body.dynamicSpec, null, 2), 'utf8');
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

  const proc = spawn(process.execPath, cmdArgs, { env: childEnv });
  activeRun = { proc, status: 'running', logs: [] };
  broadcast('status', { status: 'running' });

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

  proc.on('close', (code) => {
    activeRun.status = 'completed';
    const history = safeReadJson(path.join(ROOT_DIR, 'reports', 'history', 'history.json')) || { runs: [] };
    const latest = history.runs.length ? history.runs[history.runs.length - 1] : null;
    broadcast('done', { exitCode: code, latestRun: latest });
  });

  return { ok: true, status: 'running' };
}

function stopK6Run() {
  if (activeRun && activeRun.proc && activeRun.status === 'running') {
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
