'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('child_process');
const path = require('path');

const ENTRY = path.join(__dirname, '..', 'index.js');

// Starts the real backend entrypoint on a free port and waits until it is listening.
function startServer(port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [ENTRY], {
      env: { ...process.env, UI_API_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => reject(new Error('server did not start in time')), 10000);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('listening')) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited early with code ${code}`));
    });
  });
}

test('backend answers unknown API routes with 404 JSON', async (t) => {
  const port = 4100 + Math.floor(Math.random() * 500);
  const child = await startServer(port);
  t.after(() => child.kill());

  const res = await fetch(`http://localhost:${port}/api/does-not-exist`);
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.error, 'API route not found');
});

test('backend answers CORS preflight', async (t) => {
  const port = 4600 + Math.floor(Math.random() * 300);
  const child = await startServer(port);
  t.after(() => child.kill());

  const res = await fetch(`http://localhost:${port}/api/anything`, { method: 'OPTIONS' });
  assert.ok(res.status < 400, `expected success status, got ${res.status}`);
});
