'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const STATE_PATH = path.join(ROOT_DIR, 'load-testing', 'data', 'distributed-state.json');

function readState() {
  if (!fs.existsSync(STATE_PATH)) {
    return { workers: [], runs: [], events: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
    return {
      workers: Array.isArray(parsed.workers) ? parsed.workers : [],
      runs: Array.isArray(parsed.runs) ? parsed.runs : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch (_) {
    return { workers: [], runs: [], events: [] };
  }
}

function writeState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  const trimmed = {
    workers: (state.workers || []).slice(0, 200),
    runs: (state.runs || []).slice(0, 100),
    events: (state.events || []).slice(0, 500),
  };
  fs.writeFileSync(STATE_PATH, JSON.stringify(trimmed, null, 2), 'utf8');
}

function appendEvent(runId, workerId, eventType, severity, message) {
  const state = readState();
  state.events.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    runId,
    workerId: workerId || null,
    eventType,
    severity: severity || 'INFO',
    message,
    createdAt: new Date().toISOString(),
  });
  writeState(state);
}

module.exports = {
  ROOT_DIR,
  STATE_PATH,
  readState,
  writeState,
  appendEvent,
};
