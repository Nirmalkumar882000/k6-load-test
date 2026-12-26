'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PostgresAdapter } = require('../adapters/postgres.adapter');
const { MariadbAdapter } = require('../adapters/mariadb.adapter');
const { MysqlAdapter } = require('../adapters/mysql.adapter');
const { MongodbAdapter } = require('../adapters/mongodb.adapter');
const { validateConnectionConfig } = require('../validators/connection.validator');
const { encryptSecret, decryptSecret, maskConnection } = require('./crypto.service');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..', '..');
const STORE_PATH = path.join(ROOT_DIR, 'load-testing', 'data', 'db-connections.enc.json');

const activeAdapters = new Map();

function createAdapter(config) {
  switch (config.type) {
    case 'postgres': return new PostgresAdapter(config);
    case 'mariadb': return new MariadbAdapter(config);
    case 'mysql': return new MysqlAdapter(config);
    case 'mongodb': return new MongodbAdapter(config);
    default: throw new Error(`Unsupported database type: ${config.type}`);
  }
}

function readStore() {
  if (!fs.existsSync(STORE_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
  } catch (_) {
    return [];
  }
}

function writeStore(list) {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(list, null, 2), 'utf8');
}

function hydrateConfig(record) {
  const cfg = Object.assign({}, record);
  if (cfg.passwordEnc) cfg.password = decryptSecret(cfg.passwordEnc);
  if (cfg.uriEnc) cfg.uri = decryptSecret(cfg.uriEnc);
  delete cfg.passwordEnc;
  delete cfg.uriEnc;
  return cfg;
}

function listConnections() {
  return readStore().map(maskConnection);
}

function getConnectionById(id) {
  const rec = readStore().find((c) => c.id === id);
  if (!rec) return null;
  return hydrateConfig(rec);
}

function saveConnection(input) {
  const clean = validateConnectionConfig(input);
  const store = readStore();
  const id = clean.id || `${clean.type}-${crypto.randomBytes(4).toString('hex')}`;

  const existingIdx = store.findIndex((c) => c.id === id);
  const existing = existingIdx >= 0 ? store[existingIdx] : null;

  const toStore = Object.assign({}, clean, {
    id,
    updatedAt: new Date().toISOString(),
  });

  if (clean.password) {
    toStore.passwordEnc = encryptSecret(clean.password);
  } else if (existing && existing.passwordEnc) {
    toStore.passwordEnc = existing.passwordEnc;
  }
  delete toStore.password;

  if (clean.uri) {
    toStore.uriEnc = encryptSecret(clean.uri);
  } else if (existing && existing.uriEnc) {
    toStore.uriEnc = existing.uriEnc;
  }
  delete toStore.uri;

  if (existingIdx >= 0) store[existingIdx] = toStore;
  else store.push(toStore);

  writeStore(store);
  return maskConnection(toStore);
}

async function deleteConnection(id) {
  if (activeAdapters.has(id)) {
    try { await activeAdapters.get(id).disconnect(); } catch (_) {}
    activeAdapters.delete(id);
  }
  const store = readStore().filter((c) => c.id !== id);
  writeStore(store);
  return { ok: true, id };
}

async function testDirectOrSavedConnection(input) {
  const cfg = input.connectionId ? getConnectionById(input.connectionId) : validateConnectionConfig(input);
  if (!cfg) throw new Error('Saved connection not found');

  const adapter = createAdapter(cfg);
  try {
    const res = await adapter.testConnection();
    return Object.assign({ ok: true, type: cfg.type }, res);
  } catch (err) {
    return {
      ok: false,
      connected: false,
      type: cfg.type,
      error: err.message || 'Database connection failed',
      code: err.code || 'CONN_ERROR',
    };
  } finally {
    await adapter.disconnect().catch(() => {});
  }
}

async function getOrConnectAdapter(connectionId, directConfig) {
  if (connectionId && activeAdapters.has(connectionId)) {
    return activeAdapters.get(connectionId);
  }
  const cfg = connectionId ? getConnectionById(connectionId) : validateConnectionConfig(directConfig);
  if (!cfg) throw new Error('Database connection configuration not found');
  const adapter = createAdapter(cfg);
  await adapter.connect();
  if (connectionId) activeAdapters.set(connectionId, adapter);
  return adapter;
}

async function reconnectConnection(connectionId) {
  if (activeAdapters.has(connectionId)) {
    try { await activeAdapters.get(connectionId).disconnect(); } catch (_) {}
    activeAdapters.delete(connectionId);
  }
  return testDirectOrSavedConnection({ connectionId });
}

module.exports = {
  createAdapter,
  listConnections,
  getConnectionById,
  saveConnection,
  deleteConnection,
  testDirectOrSavedConnection,
  getOrConnectAdapter,
  reconnectConnection,
};
