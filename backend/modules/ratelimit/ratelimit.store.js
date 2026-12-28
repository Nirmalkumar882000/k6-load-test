'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(__dirname, '..', '..', '..', 'load-testing', 'data');
const STORE_PATH = path.join(DATA_DIR, 'rate-limits.json');

function makeEndpointKey(method = 'GET', url = '/') {
  const m = String(method || 'GET').trim().toUpperCase();
  const u = String(url || '/').trim();
  return `${m} ${u}`;
}

function defaultManualConfig() {
  return {
    maxRequests: null,
    windowSec: 60,
    burstLimit: null,
    scope: 'unknown', // 'unknown' | 'ip' | 'user' | 'api_key' | 'global'
    safetyMarginPct: 10,
    maxRetries: 2,
    respectCooldown: true,
  };
}

function defaultStats() {
  return {
    totalRequests: 0,
    allowedCount: 0,
    queuedCount: 0,
    throttled429Count: 0,
    retryCount: 0,
    totalQueueWaitMs: 0,
    detectionFailures: 0,
    waitingInQueue: 0,
  };
}

function createEndpointRecord({ url, method = 'GET', mode = 'hybrid', manualConfig = {}, protectionEnabled = true }) {
  const key = makeEndpointKey(method, url);
  return {
    key,
    url: String(url || '/').trim(),
    method: String(method || 'GET').trim().toUpperCase(),
    mode: ['auto', 'manual', 'hybrid'].includes(mode) ? mode : 'hybrid',
    protectionEnabled: Boolean(protectionEnabled),
    detectionStatus: 'UNKNOWN', // 'DETECTED' | 'MANUAL' | 'HYBRID' | 'UNKNOWN' | 'COOLDOWN'
    detectionSource: 'NONE',
    confidence: 'NONE', // 'HIGH' | 'MEDIUM' | 'CONFIGURED' | 'NONE'
    detectedLimit: null,
    remaining: null,
    windowSec: null,
    resetAt: null,
    retryAfterSec: null,
    cooldownUntil: null,
    scope: manualConfig.scope || 'unknown',
    manualConfig: { ...defaultManualConfig(), ...manualConfig },
    stats: defaultStats(),
    windowTokens: null,
    windowStartedAt: null,
    lastUpdatedAt: new Date().toISOString(),
  };
}

class RateLimitStore {
  constructor(storePath = STORE_PATH) {
    this.storePath = storePath;
    this.endpoints = new Map();
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = JSON.parse(fs.readFileSync(this.storePath, 'utf8'));
        const list = Array.isArray(raw.endpoints) ? raw.endpoints : [];
        for (const item of list) {
          if (item && item.key) {
            this.endpoints.set(item.key, {
              ...createEndpointRecord(item),
              ...item,
              manualConfig: { ...defaultManualConfig(), ...(item.manualConfig || {}) },
              stats: { ...defaultStats(), ...(item.stats || {}), waitingInQueue: 0 },
            });
          }
        }
      }
    } catch {
      // ignore corrupted store
    }
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.storePath), { recursive: true });
      const payload = {
        updatedAt: new Date().toISOString(),
        endpoints: Array.from(this.endpoints.values()),
      };
      fs.writeFileSync(this.storePath, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // ignore disk errors
    }
  }

  list() {
    return Array.from(this.endpoints.values());
  }

  get(key) {
    return this.endpoints.get(key) || null;
  }

  getOrCreate({ url, method = 'GET', mode = 'hybrid' }) {
    const key = makeEndpointKey(method, url);
    if (!this.endpoints.has(key)) {
      const rec = createEndpointRecord({ url, method, mode });
      this.endpoints.set(key, rec);
      this.save();
    }
    return this.endpoints.get(key);
  }

  upsert(input) {
    const key = makeEndpointKey(input.method, input.url);
    const existing = this.endpoints.get(key) || createEndpointRecord(input);
    const mergedManual = {
      ...existing.manualConfig,
      ...(input.manualConfig || {}),
    };
    const nextMode = ['auto', 'manual', 'hybrid'].includes(input.mode) ? input.mode : existing.mode;
    const updated = {
      ...existing,
      url: String(input.url || existing.url).trim(),
      method: String(input.method || existing.method).trim().toUpperCase(),
      mode: nextMode,
      protectionEnabled: input.protectionEnabled !== undefined ? Boolean(input.protectionEnabled) : existing.protectionEnabled,
      manualConfig: mergedManual,
      scope: mergedManual.scope && mergedManual.scope !== 'unknown' ? mergedManual.scope : existing.scope,
      lastUpdatedAt: new Date().toISOString(),
    };

    // Recompute effective status for manual/hybrid
    if (nextMode === 'manual' && mergedManual.maxRequests > 0) {
      updated.detectionStatus = 'MANUAL';
      updated.detectionSource = 'MANUAL_CONFIG';
      updated.confidence = 'CONFIGURED';
    } else if (nextMode === 'hybrid' && updated.detectedLimit === null && mergedManual.maxRequests > 0) {
      updated.detectionStatus = 'HYBRID';
      updated.detectionSource = 'MANUAL_FALLBACK';
      updated.confidence = 'CONFIGURED';
    } else if (updated.detectedLimit === null && (!mergedManual.maxRequests || nextMode === 'auto')) {
      updated.detectionStatus = 'UNKNOWN';
    }

    this.endpoints.set(key, updated);
    this.save();
    return updated;
  }

  remove(key) {
    const deleted = this.endpoints.delete(key);
    if (deleted) this.save();
    return deleted;
  }

  resetStats(key) {
    const rec = this.endpoints.get(key);
    if (!rec) return null;
    rec.stats = defaultStats();
    rec.cooldownUntil = null;
    rec.windowTokens = null;
    rec.windowStartedAt = null;
    rec.lastUpdatedAt = new Date().toISOString();
    this.save();
    return rec;
  }
}

module.exports = {
  RateLimitStore,
  makeEndpointKey,
  createEndpointRecord,
};
