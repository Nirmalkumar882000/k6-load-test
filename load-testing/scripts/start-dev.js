#!/usr/bin/env node
/**
 * Single-Command Full-Stack Runner (Frontend + Backend + Load-Testing Validation)
 * Usage:
 *   npm run dev               # Runs config check + Backend (4000) + Vite Frontend (5173)
 *   node load-testing/scripts/start-dev.js --mock   # Also starts local mock API (3000)
 */
'use strict';

const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const isWin = process.platform === 'win32';
const withMock = process.argv.includes('--mock');

function prefixStream(stream, tag) {
  let buf = '';
  stream.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() || '';
    for (const line of lines) {
      if (line.trim()) console.log(`[${tag}] ${line}`);
    }
  });
}

// 1. Pre-flight validate load-testing configs & 1,000-user CSV
const val = spawnSync(process.execPath, [path.join(ROOT_DIR, 'load-testing', 'scripts', 'validate-config.js')], {
  cwd: ROOT_DIR,
  stdio: 'inherit',
});
if (val.status !== 0) {
  process.exit(1);
}

console.log('\n======================================================================');
console.log('  Kanchi K6 Full-Stack Platform Starting...');
console.log('  Frontend UI  : http://localhost:5173');
console.log('  Backend API  : http://localhost:4000');
if (withMock) {
  console.log('  Mock Target  : http://localhost:3000');
}
console.log('  Press Ctrl + C to stop all services.');
console.log('======================================================================\n');

const children = [];

// 2. Start Backend API + K6 Orchestrator (port 4000)
const apiProc = spawn(process.execPath, [path.join(ROOT_DIR, 'backend', 'index.js')], {
  cwd: ROOT_DIR,
  env: process.env,
});
prefixStream(apiProc.stdout, 'BACKEND');
prefixStream(apiProc.stderr, 'BACKEND');
children.push(apiProc);

// 3. Start React Vite Frontend (port 5173)
const uiProc = spawn(
  isWin ? 'npm.cmd' : 'npm',
  ['--prefix', path.join(ROOT_DIR, 'frontend'), 'run', 'dev'],
  { cwd: ROOT_DIR, env: process.env, shell: isWin }
);
prefixStream(uiProc.stdout, 'FRONTEND');
prefixStream(uiProc.stderr, 'FRONTEND');
children.push(uiProc);

// 4. Auto-start 10 local Distributed Worker Agents after backend is ready
setTimeout(() => {
  const workersProc = spawn(
    process.execPath,
    [path.join(ROOT_DIR, 'load-testing', 'distributed', 'start-local-workers.js')],
    { cwd: ROOT_DIR, env: process.env }
  );
  prefixStream(workersProc.stdout, 'WORKERS');
  prefixStream(workersProc.stderr, 'WORKERS');
  children.push(workersProc);
}, 2000);

// 5. Optional local mock API target (port 3000)
if (withMock) {
  const mockProc = spawn(process.execPath, [path.join(ROOT_DIR, 'load-testing', 'scripts', 'mock-server.js')], {
    cwd: ROOT_DIR,
    env: process.env,
  });
  prefixStream(mockProc.stdout, 'MOCK-API');
  prefixStream(mockProc.stderr, 'MOCK-API');
  children.push(mockProc);
}

function shutdown() {
  for (const child of children) {
    try { child.kill('SIGTERM'); } catch (_) {}
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
