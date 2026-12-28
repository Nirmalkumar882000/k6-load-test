import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { parseRateLimitHeaders } from '../header-parser.js';
import { RateLimitStore } from '../ratelimit.store.js';
import { DynamicRateLimitScheduler } from '../scheduler.service.js';

function createTempScheduler() {
  const tmpFile = path.join(os.tmpdir(), `k6-rl-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  const store = new RateLimitStore(tmpFile);
  const scheduler = new DynamicRateLimitScheduler(store);
  return {
    store,
    scheduler,
    cleanup: () => {
      try { fs.unlinkSync(tmpFile); } catch {}
    },
  };
}

test('1. API with standard RateLimit-* headers', () => {
  const parsed = parseRateLimitHeaders({
    'RateLimit-Limit': '100',
    'RateLimit-Remaining': '85',
    'RateLimit-Reset': '30',
    'RateLimit-Policy': '100;w=60',
  }, 1000000);

  assert.equal(parsed.detected, true);
  assert.equal(parsed.detectionSource, 'STANDARD_HEADERS');
  assert.equal(parsed.limit, 100);
  assert.equal(parsed.remaining, 85);
  assert.equal(parsed.windowSec, 60);
  assert.equal(parsed.resetAt, 1030000);
  assert.equal(parsed.scope, null);
});

test('2. API with X-RateLimit-* headers', () => {
  const parsed = parseRateLimitHeaders({
    'X-RateLimit-Limit': '50',
    'X-RateLimit-Remaining': '12',
    'X-RateLimit-Reset': '1700000060',
  });

  assert.equal(parsed.detected, true);
  assert.equal(parsed.detectionSource, 'X_RATELIMIT_HEADERS');
  assert.equal(parsed.limit, 50);
  assert.equal(parsed.remaining, 12);
  assert.equal(parsed.resetAt, 1700000060 * 1000);
});

test('3. API returning Retry-After (seconds and HTTP-date)', () => {
  const secParsed = parseRateLimitHeaders({ 'Retry-After': '45' }, 1000000);
  assert.equal(secParsed.detected, true);
  assert.equal(secParsed.detectionSource, 'RETRY_AFTER_HEADER');
  assert.equal(secParsed.retryAfterSec, 45);

  const futureIso = new Date(1000000 + 25000).toUTCString();
  const dateParsed = parseRateLimitHeaders({ 'Retry-After': futureIso }, 1000000);
  assert.equal(dateParsed.retryAfterSec, 25);
});

test('4. API without rate-limit headers on HTTP 200 stays UNKNOWN (never invents limits)', () => {
  const { scheduler, cleanup } = createTempScheduler();
  try {
    const rec = scheduler.recordFeedback({
      url: 'https://example.test/api/health',
      method: 'GET',
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(rec.detectionStatus, 'UNKNOWN');
    assert.equal(rec.detectedLimit, null);
    assert.equal(rec.scope, 'unknown');
  } finally {
    cleanup();
  }
});

test('5. Different endpoints maintain independent rate-limit state', () => {
  const { scheduler, cleanup } = createTempScheduler();
  try {
    scheduler.recordFeedback({
      url: 'https://example.test/api/a',
      method: 'POST',
      status: 200,
      headers: { 'RateLimit-Limit': '10', 'RateLimit-Remaining': '9' },
    });
    scheduler.recordFeedback({
      url: 'https://example.test/api/b',
      method: 'GET',
      status: 200,
      headers: { 'RateLimit-Limit': '200', 'RateLimit-Remaining': '199' },
    });

    const snap = scheduler.getLiveSnapshot();
    const epA = snap.endpoints.find((e) => e.url.endsWith('/api/a'));
    const epB = snap.endpoints.find((e) => e.url.endsWith('/api/b'));
    assert.equal(epA.detectedLimit, 10);
    assert.equal(epB.detectedLimit, 200);
  } finally {
    cleanup();
  }
});

test('6. Multiple VUs sharing one IP scope coordinate through shared bucket', () => {
  const { store, scheduler, cleanup } = createTempScheduler();
  try {
    store.upsert({
      url: 'https://example.test/api/otp',
      method: 'POST',
      mode: 'manual',
      protectionEnabled: true,
      manualConfig: { maxRequests: 3, windowSec: 60, scope: 'ip', safetyMarginPct: 0 },
    });

    const d1 = scheduler.acquireSlot({ url: 'https://example.test/api/otp', method: 'POST', scopeKey: '203.0.113.5' });
    const d2 = scheduler.acquireSlot({ url: 'https://example.test/api/otp', method: 'POST', scopeKey: '203.0.113.5' });
    const d3 = scheduler.acquireSlot({ url: 'https://example.test/api/otp', method: 'POST', scopeKey: '203.0.113.5' });
    const d4 = scheduler.acquireSlot({ url: 'https://example.test/api/otp', method: 'POST', scopeKey: '203.0.113.5' });

    assert.equal(d1.action, 'PROCEED');
    assert.equal(d2.action, 'PROCEED');
    assert.equal(d3.action, 'PROCEED');
    assert.equal(d4.action, 'WAIT');
    assert.equal(d4.reason, 'BUDGET_EXHAUSTED');
  } finally {
    cleanup();
  }
});

test('7. Multiple distributed workers partition budgets explicitly', () => {
  const { scheduler, cleanup } = createTempScheduler();
  try {
    const w0 = scheduler.partitionBudget(100, 3, 0);
    const w1 = scheduler.partitionBudget(100, 3, 1);
    const w2 = scheduler.partitionBudget(100, 3, 2);
    assert.equal(w0, 34);
    assert.equal(w1, 33);
    assert.equal(w2, 33);
    assert.equal(w0 + w1 + w2, 100);
  } finally {
    cleanup();
  }
});

test('8. Rate limit 429 triggers cooldown and resets cleanly after window', () => {
  const { scheduler, cleanup } = createTempScheduler();
  try {
    const t0 = 1000000;
    const rec = scheduler.recordFeedback({
      url: 'https://example.test/api/login',
      method: 'POST',
      status: 429,
      headers: { 'Retry-After': '10' },
    }, t0);

    assert.equal(rec.detectionStatus, 'COOLDOWN');
    assert.equal(rec.stats.throttled429Count, 1);

    const during = scheduler.acquireSlot({ url: 'https://example.test/api/login', method: 'POST' }, t0 + 2000);
    assert.equal(during.action, 'WAIT');
    assert.equal(during.reason, 'COOLDOWN_ACTIVE');

    const after = scheduler.acquireSlot({ url: 'https://example.test/api/login', method: 'POST' }, t0 + 12000);
    assert.equal(after.action, 'PROCEED');
  } finally {
    cleanup();
  }
});

test('9. Missing or malformed headers are handled safely without throwing', () => {
  const parsed = parseRateLimitHeaders({
    'RateLimit-Limit': 'not-a-number',
    'RateLimit-Remaining': '',
    'RateLimit-Reset': 'invalid-date',
    'Retry-After': 'garbage',
  });

  assert.equal(parsed.detected, false);
  assert.equal(parsed.limit, null);
  assert.equal(parsed.remaining, null);
  assert.equal(parsed.resetAt, null);
  assert.equal(parsed.retryAfterSec, null);
});

test('10. Manual override and Hybrid fallback work without inventing auto limits', () => {
  const { store, scheduler, cleanup } = createTempScheduler();
  try {
    // Hybrid with no headers yet -> uses manual fallback
    store.upsert({
      url: 'https://example.test/api/orders',
      method: 'POST',
      mode: 'hybrid',
      manualConfig: { maxRequests: 40, windowSec: 60, safetyMarginPct: 10 },
    });
    let policy = scheduler.getEffectivePolicy(store.get('POST https://example.test/api/orders'));
    assert.equal(policy.status, 'HYBRID');
    assert.equal(policy.source, 'MANUAL_FALLBACK');
    assert.equal(policy.effectiveLimit, 36); // 40 with 10% safety margin

    // Server header arrives -> Hybrid prefers real server limit
    scheduler.recordFeedback({
      url: 'https://example.test/api/orders',
      method: 'POST',
      status: 200,
      headers: { 'RateLimit-Limit': '100', 'RateLimit-Remaining': '99' },
    });
    policy = scheduler.getEffectivePolicy(store.get('POST https://example.test/api/orders'));
    assert.equal(policy.status, 'DETECTED');
    assert.equal(policy.rawLimit, 100);
    assert.equal(policy.effectiveLimit, 90);

    // Explicit manual override -> ignores server headers
    store.upsert({
      url: 'https://example.test/api/orders',
      method: 'POST',
      mode: 'manual',
      manualConfig: { maxRequests: 20, windowSec: 60, safetyMarginPct: 0 },
    });
    policy = scheduler.getEffectivePolicy(store.get('POST https://example.test/api/orders'));
    assert.equal(policy.status, 'MANUAL');
    assert.equal(policy.effectiveLimit, 20);
  } finally {
    cleanup();
  }
});
