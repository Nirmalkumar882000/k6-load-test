'use strict';

const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
const { ROOT_DIR, readState, writeState, appendEvent } = require('./storage.service');

const HEARTBEAT_STALE_MS = 25000;
const HMAC_SECRET = process.env.DISTRIBUTED_HMAC_SECRET || crypto.randomBytes(32).toString('hex');
let localWorkersProc = null;

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function maskWorker(w) {
  const out = Object.assign({}, w);
  delete out.tokenHash;
  return out;
}

function signExecutionToken(runId, workerId, ttlMs = 3600000) {
  const payload = { runId, workerId, exp: Date.now() + ttlMs };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', HMAC_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyExecutionToken(token, expectedRunId, expectedWorkerId) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [body, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', HMAC_SECRET).update(body).digest('base64url');
  if (sig.length !== expectedSig.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return false;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp < Date.now()) return false;
    if (expectedRunId && payload.runId !== expectedRunId) return false;
    if (expectedWorkerId && payload.workerId !== expectedWorkerId) return false;
    return payload;
  } catch (_) {
    return false;
  }
}

function ensureDefaultWorkers(state) {
  if (state.workers && state.workers.length > 0) return false;
  const nowIso = new Date().toISOString();
  for (let i = 1; i <= 10; i++) {
    const port = 4100 + i;
    const token = `k6w_default_worker_${i}`;
    state.workers.push({
      workerId: `wrk-${i}`,
      workerName: `worker-${i}`,
      publicIp: `127.0.0.${i}`,
      verifiedEgressIp: null,
      privateIp: '',
      hostname: `worker-node-${i}`,
      agentUrl: `http://127.0.0.1:${port}`,
      status: 'OFFLINE',
      enabled: true,
      cpuUsage: 0,
      ramUsage: 0,
      cpuCores: 4,
      k6Version: 'unknown',
      lastHeartbeat: null,
      assignedVUs: 0,
      maxSupportedVUs: 200,
      health: 'UNKNOWN',
      tokenHash: hashToken(token),
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }
  return true;
}

function refreshWorkerStatuses(state) {
  const now = Date.now();
  let changed = false;
  for (const w of state.workers) {
    if (!w.enabled) {
      if (w.status !== 'DISABLED') {
        w.status = 'DISABLED';
        w.health = 'DISABLED';
        changed = true;
      }
      continue;
    }
    const last = w.lastHeartbeat ? new Date(w.lastHeartbeat).getTime() : 0;
    if (!last || now - last > HEARTBEAT_STALE_MS) {
      if (w.status !== 'OFFLINE') {
        w.status = 'OFFLINE';
        w.health = 'UNREACHABLE';
        changed = true;

        // Mark any active worker segment as INCOMPLETE on heartbeat timeout
        for (const run of state.runs || []) {
          if (run.status === 'RUNNING' && run.workerStates && run.workerStates[w.workerId]) {
            const ws = run.workerStates[w.workerId];
            if (ws.status === 'RUNNING' || ws.status === 'READY') {
              ws.status = 'INCOMPLETE';
              ws.activeVUs = 0;
              ws.failureReason = 'Worker heartbeat timeout (>25s)';
              appendEvent(run.runId, w.workerId, 'WORKER_HEARTBEAT_TIMEOUT', 'ERROR', `${w.workerName} timed out; segment marked INCOMPLETE.`);
            }
          }
        }
      }
    }
  }
  return changed;
}

function listWorkers() {
  const state = readState();
  let dirty = ensureDefaultWorkers(state);
  if (refreshWorkerStatuses(state)) dirty = true;
  if (dirty) writeState(state);
  return state.workers.map(maskWorker);
}

function getWorkerById(workerId) {
  const state = readState();
  refreshWorkerStatuses(state);
  const w = state.workers.find((x) => x.workerId === workerId);
  return w ? maskWorker(w) : null;
}

function registerOrUpdateWorker(input) {
  const state = readState();
  const workerId = String(input.workerId || `wrk-${crypto.randomBytes(4).toString('hex')}`).trim();
  const existingIdx = state.workers.findIndex((w) => w.workerId === workerId);
  const existing = existingIdx >= 0 ? state.workers[existingIdx] : null;

  const plainToken = input.workerToken || (existing ? null : `k6w_${crypto.randomBytes(24).toString('hex')}`);
  const tokenHash = plainToken ? hashToken(plainToken) : (existing ? existing.tokenHash : hashToken(crypto.randomBytes(16).toString('hex')));

  const nowIso = new Date().toISOString();
  const record = {
    workerId,
    workerName: String(input.workerName || (existing && existing.workerName) || workerId).trim(),
    publicIp: String(input.publicIp || (existing && existing.publicIp) || '127.0.0.1').trim(),
    verifiedEgressIp: existing ? existing.verifiedEgressIp : null,
    privateIp: input.privateIp !== undefined ? String(input.privateIp || '').trim() : (existing ? existing.privateIp : ''),
    hostname: String(input.hostname || (existing && existing.hostname) || 'unknown-host').trim(),
    agentUrl: String(input.agentUrl || (existing && existing.agentUrl) || '').trim().replace(/\/+$/, ''),
    status: input.enabled === false ? 'DISABLED' : (existing ? existing.status : 'OFFLINE'),
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : (existing ? existing.enabled : true),
    cpuUsage: existing ? existing.cpuUsage : 0,
    ramUsage: existing ? existing.ramUsage : 0,
    cpuCores: Number(input.cpuCores || (existing && existing.cpuCores) || 1),
    k6Version: String(input.k6Version || (existing && existing.k6Version) || 'unknown'),
    lastHeartbeat: existing ? existing.lastHeartbeat : null,
    assignedVUs: existing ? existing.assignedVUs : 0,
    maxSupportedVUs: Math.max(1, Number(input.maxSupportedVUs || (existing && existing.maxSupportedVUs) || 500)),
    health: existing ? existing.health : 'UNKNOWN',
    tokenHash,
    createdAt: existing ? existing.createdAt : nowIso,
    updatedAt: nowIso,
  };

  if (existingIdx >= 0) state.workers[existingIdx] = record;
  else state.workers.push(record);

  writeState(state);
  const out = maskWorker(record);
  if (plainToken) out.issuedToken = plainToken;
  return out;
}

function authenticateWorker(workerId, token) {
  if (!workerId || !token) return null;
  const state = readState();
  const w = state.workers.find((x) => x.workerId === workerId);
  if (!w) return null;
  if (hashToken(token) !== w.tokenHash) return null;
  return w;
}

function recordHeartbeat(workerId, metrics = {}) {
  const state = readState();
  const w = state.workers.find((x) => x.workerId === workerId);
  if (!w) return null;

  w.lastHeartbeat = new Date().toISOString();
  if (metrics.publicIp) w.publicIp = String(metrics.publicIp);
  if (metrics.verifiedEgressIp) w.verifiedEgressIp = String(metrics.verifiedEgressIp);
  if (metrics.privateIp !== undefined) w.privateIp = String(metrics.privateIp || '');
  if (metrics.hostname) w.hostname = String(metrics.hostname);
  if (metrics.agentUrl) w.agentUrl = String(metrics.agentUrl).replace(/\/+$/, '');
  if (metrics.cpuUsage !== undefined) w.cpuUsage = Number(metrics.cpuUsage) || 0;
  if (metrics.ramUsage !== undefined) w.ramUsage = Number(metrics.ramUsage) || 0;
  if (metrics.cpuCores !== undefined) w.cpuCores = Number(metrics.cpuCores) || 1;
  if (metrics.k6Version) w.k6Version = String(metrics.k6Version);
  if (metrics.assignedVUs !== undefined) w.assignedVUs = Number(metrics.assignedVUs) || 0;

  if (!w.enabled) {
    w.status = 'DISABLED';
    w.health = 'DISABLED';
  } else {
    w.status = metrics.busy ? 'BUSY' : 'ONLINE';
    w.health = (w.cpuUsage > 92 || w.ramUsage > 92) ? 'DEGRADED' : 'HEALTHY';
  }
  w.updatedAt = w.lastHeartbeat;
  writeState(state);
  return maskWorker(w);
}

function setWorkerEnabled(workerId, enabled) {
  const state = readState();
  const w = state.workers.find((x) => x.workerId === workerId);
  if (!w) return null;
  w.enabled = Boolean(enabled);
  w.status = w.enabled ? (w.lastHeartbeat ? 'ONLINE' : 'OFFLINE') : 'DISABLED';
  w.health = w.enabled ? (w.lastHeartbeat ? 'HEALTHY' : 'UNKNOWN') : 'DISABLED';
  w.updatedAt = new Date().toISOString();
  writeState(state);
  return maskWorker(w);
}

function removeWorker(workerId) {
  const state = readState();
  const before = state.workers.length;
  state.workers = state.workers.filter((w) => w.workerId !== workerId);
  if (state.workers.length === before) return false;
  writeState(state);
  return true;
}

async function checkWorkerHealth(workerId) {
  const state = readState();
  const w = state.workers.find((x) => x.workerId === workerId);
  if (!w) throw new Error('Worker not found');
  if (!w.agentUrl) throw new Error('Worker agentUrl is not configured');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${w.agentUrl}/agent/health`, { signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return recordHeartbeat(workerId, {
      verifiedEgressIp: data.verifiedEgressIp,
      cpuUsage: data.cpuUsage,
      ramUsage: data.ramUsage,
      cpuCores: data.cpuCores,
      k6Version: data.k6Version,
      hostname: data.hostname,
      busy: data.busy,
    });
  } catch (err) {
    w.status = 'OFFLINE';
    w.health = 'UNREACHABLE';
    w.updatedAt = new Date().toISOString();
    writeState(state);
    throw new Error(`Health check failed for ${w.workerName}: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

function startLocalWorkers() {
  if (localWorkersProc && !localWorkersProc.killed) {
    return { ok: true, alreadyRunning: true, pid: localWorkersProc.pid };
  }
  const script = path.join(ROOT_DIR, 'load-testing', 'distributed', 'start-local-workers.js');
  localWorkersProc = spawn(process.execPath, [script], {
    cwd: ROOT_DIR,
    env: process.env,
    stdio: 'ignore',
  });
  localWorkersProc.on('exit', () => {
    localWorkersProc = null;
  });
  return { ok: true, alreadyRunning: false, pid: localWorkersProc.pid };
}

function stopLocalWorkers() {
  if (localWorkersProc && !localWorkersProc.killed) {
    try { localWorkersProc.kill('SIGTERM'); } catch (_) {}
    localWorkersProc = null;
    return { ok: true, stopped: true };
  }
  return { ok: true, stopped: false };
}

module.exports = {
  HEARTBEAT_STALE_MS,
  hashToken,
  listWorkers,
  getWorkerById,
  registerOrUpdateWorker,
  authenticateWorker,
  recordHeartbeat,
  setWorkerEnabled,
  removeWorker,
  checkWorkerHealth,
  signExecutionToken,
  verifyExecutionToken,
  startLocalWorkers,
  stopLocalWorkers,
};
