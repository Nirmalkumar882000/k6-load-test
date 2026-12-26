'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { safeReadJson } = require('../utils/http.util');

const ROOT_DIR = path.resolve(__dirname, '..', '..', 'load-testing');

function getUsersSummary() {
  const csvPath = path.join(ROOT_DIR, 'data', 'users.csv');
  if (!fs.existsSync(csvPath)) return { count: 0, preview: [] };
  const lines = fs.readFileSync(csvPath, 'utf8').trim().split(/\r?\n/);
  if (lines.length < 2) return { count: 0, preview: [] };

  const headers = lines[0].split(',').map((h) => h.trim());
  const preview = [];
  for (let i = 1; i < Math.min(lines.length, 16); i++) {
    const vals = lines[i].split(',').map((v) => v.trim());
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = h.toLowerCase().includes('password') ? '********' : (vals[idx] || '');
    });
    preview.push(row);
  }
  return { count: lines.length - 1, preview };
}

function getAllConfigs() {
  const registry = safeReadJson(path.join(ROOT_DIR, 'config', 'apis', 'registry.json')) || { website: [], mobile: [] };
  const testConfig = safeReadJson(path.join(ROOT_DIR, 'config', 'test-config.json')) || {};
  const thresholds = safeReadJson(path.join(ROOT_DIR, 'config', 'thresholds.json')) || {};

  const apis = { website: [], mobile: [] };
  for (const ch of ['website', 'mobile']) {
    for (const id of registry[ch] || []) {
      const cfg = safeReadJson(path.join(ROOT_DIR, 'config', 'apis', ch, `${id}.json`));
      if (cfg) apis[ch].push(cfg);
    }
  }

  const environments = {};
  for (const e of ['local', 'uat', 'staging', 'custom', 'logistic']) {
    const ec = safeReadJson(path.join(ROOT_DIR, 'config', 'environments', `${e}.json`));
    if (ec) environments[e] = ec;
  }

  return {
    apis,
    environments,
    testConfig,
    thresholds,
    users: getUsersSummary(),
  };
}

function saveApiConfig({ channel, id, config }) {
  const ch = channel === 'mobile' ? 'mobile' : 'website';
  const cleanId = String(id || '').toLowerCase().replace(/[^a-z0-9-_]/g, '');
  if (!cleanId) throw new Error('Valid API id is required');

  const apiPath = path.join(ROOT_DIR, 'config', 'apis', ch, `${cleanId}.json`);
  fs.mkdirSync(path.dirname(apiPath), { recursive: true });
  fs.writeFileSync(apiPath, JSON.stringify(config, null, 2), 'utf8');

  const regPath = path.join(ROOT_DIR, 'config', 'apis', 'registry.json');
  const reg = safeReadJson(regPath) || { website: [], mobile: [], apis: [] };
  if (!reg[ch].includes(cleanId)) reg[ch].push(cleanId);
  if (!reg.apis.includes(cleanId)) reg.apis.push(cleanId);
  fs.writeFileSync(regPath, JSON.stringify(reg, null, 2), 'utf8');

  return { ok: true, id: cleanId, channel: ch };
}

function generateSyntheticUsers(countInput) {
  const count = Math.min(5000, Math.max(1, parseInt(countInput || '1000', 10)));
  execFileSync(process.execPath, [path.join(ROOT_DIR, 'scripts', 'generate-test-data.js')], {
    env: Object.assign({}, process.env, { TEST_USER_COUNT: String(count) }),
    encoding: 'utf8',
  });
  return { ok: true, users: getUsersSummary() };
}

function saveUploadedUsersCsv(csvText) {
  if (!csvText || typeof csvText !== 'string') {
    throw new Error('csv string is required');
  }
  const csvPath = path.join(ROOT_DIR, 'data', 'users.csv');
  fs.writeFileSync(csvPath, csvText.trim() + '\n', 'utf8');
  return { ok: true, users: getUsersSummary() };
}

module.exports = {
  getAllConfigs,
  saveApiConfig,
  generateSyntheticUsers,
  saveUploadedUsersCsv,
};
