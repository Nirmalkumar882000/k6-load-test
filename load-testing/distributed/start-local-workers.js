#!/usr/bin/env node
/**
 * Starts 10 local K6 Worker Agents (ports 4101..4110) for local multi-worker testing.
 */
'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { readState, writeState } = require('../../backend/modules/distributed/storage.service');
const workerService = require('../../backend/modules/distributed/worker.service');

const AGENT_SCRIPT = path.join(__dirname, 'worker-agent.js');
const ORCHESTRATOR_URL = (process.env.ORCHESTRATOR_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

function main() {
  workerService.listWorkers();
  const state = readState();
  const children = [];

  for (let i = 0; i < Math.min(10, state.workers.length); i++) {
    const w = state.workers[i];
    const portMatch = String(w.agentUrl || '').match(/:(\d+)/);
    const port = portMatch ? portMatch[1] : String(4101 + i);
    const devToken = `k6w_default_worker_${i + 1}`;
    w.tokenHash = workerService.hashToken(devToken);

    const child = spawn(
      process.execPath,
      [
        AGENT_SCRIPT,
        '--port', port,
        '--orchestrator', ORCHESTRATOR_URL,
        '--id', w.workerId,
        '--name', w.workerName,
        '--public-ip', w.publicIp || '127.0.0.1',
        '--agent-url', w.agentUrl || `http://127.0.0.1:${port}`,
        '--token', devToken,
        '--max-vus', String(w.maxSupportedVUs || 200),
      ],
      { stdio: 'inherit' }
    );
    children.push(child);
  }
  writeState(state);

  console.log(`[Distributed] Started ${children.length} local worker agents against ${ORCHESTRATOR_URL}. Press Ctrl+C to stop all.`);

  const shutdown = () => {
    for (const c of children) {
      try { c.kill('SIGTERM'); } catch (_) {}
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
