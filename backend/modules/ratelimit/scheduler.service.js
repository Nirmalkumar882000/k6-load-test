'use strict';

const { parseRateLimitHeaders } = require('./header-parser');
const { makeEndpointKey } = require('./ratelimit.store');

class DynamicRateLimitScheduler {
  constructor(store) {
    this.store = store;
    // Shared scope buckets keyed by `${scope}:${scopeKey}` when scope !== 'unknown'
    this.scopeBuckets = new Map();
    this.consecutive429ByKey = new Map();
  }

  getEffectivePolicy(rec) {
    const manual = rec.manualConfig || {};
    const safetyMarginPct = Math.min(50, Math.max(0, Number(manual.safetyMarginPct ?? 10)));
    const windowSec = Math.max(1, Number(rec.windowSec || manual.windowSec || 60));

    let rawLimit = null;
    let source = 'NONE';
    let status = 'UNKNOWN';

    if (rec.mode === 'auto') {
      if (rec.detectedLimit !== null && rec.detectedLimit > 0) {
        rawLimit = rec.detectedLimit;
        source = rec.detectionSource || 'HEADER_DETECTED';
        status = 'DETECTED';
      }
    } else if (rec.mode === 'manual') {
      if (manual.maxRequests !== null && Number(manual.maxRequests) > 0) {
        rawLimit = Number(manual.maxRequests);
        source = 'MANUAL_CONFIG';
        status = 'MANUAL';
      }
    } else {
      // hybrid
      if (rec.detectedLimit !== null && rec.detectedLimit > 0) {
        rawLimit = rec.detectedLimit;
        source = rec.detectionSource || 'HEADER_DETECTED';
        status = 'DETECTED';
      } else if (manual.maxRequests !== null && Number(manual.maxRequests) > 0) {
        rawLimit = Number(manual.maxRequests);
        source = 'MANUAL_FALLBACK';
        status = 'HYBRID';
      }
    }

    const effectiveLimit =
      rawLimit !== null ? Math.max(1, Math.floor(rawLimit * (1 - safetyMarginPct / 100))) : null;

    return {
      rawLimit,
      effectiveLimit,
      windowSec,
      safetyMarginPct,
      source,
      status,
    };
  }

  getBucket(rec, policy, scopeKey = 'default') {
    const now = Date.now();
    const useSharedScope = rec.scope && rec.scope !== 'unknown';
    const bucketKey = useSharedScope ? `scope:${rec.scope}:${scopeKey}` : `ep:${rec.key}`;

    let bucket = this.scopeBuckets.get(bucketKey);
    const windowMs = policy.windowSec * 1000;

    if (!bucket || now - bucket.windowStartedAt >= windowMs || (rec.resetAt && now >= rec.resetAt && bucket.windowStartedAt < rec.resetAt)) {
      const initialRemaining =
        rec.remaining !== null && rec.mode !== 'manual' && policy.effectiveLimit !== null
          ? Math.min(policy.effectiveLimit, rec.remaining)
          : policy.effectiveLimit;

      bucket = {
        windowStartedAt: now,
        tokens: initialRemaining,
        capacity: policy.effectiveLimit,
      };
      this.scopeBuckets.set(bucketKey, bucket);
    }

    return { bucketKey, bucket };
  }

  acquireSlot({ url, method = 'GET', scopeKey = 'default', protectionEnabled = null }, nowMs = Date.now()) {
    const rec = this.store.getOrCreate({ url, method });
    const policy = this.getEffectivePolicy(rec);
    const activeProtection = protectionEnabled !== null ? Boolean(protectionEnabled) : rec.protectionEnabled;

    rec.stats.totalRequests += 1;

    // 1. If protection is disabled (e.g. intentional 429 stress testing), do not throttle
    if (!activeProtection) {
      rec.stats.allowedCount += 1;
      rec.lastUpdatedAt = new Date(nowMs).toISOString();
      return {
        action: 'PROCEED',
        waitMs: 0,
        key: rec.key,
        effectiveLimit: policy.effectiveLimit,
        remaining: rec.remaining,
        detectionStatus: rec.cooldownUntil && nowMs < rec.cooldownUntil ? 'COOLDOWN' : policy.status,
        detectionSource: policy.source,
        scope: rec.scope,
        cooldownRemainingMs: rec.cooldownUntil && nowMs < rec.cooldownUntil ? rec.cooldownUntil - nowMs : 0,
      };
    }

    // 2. Respect active cooldown from HTTP 429 / Retry-After
    if (rec.cooldownUntil && nowMs < rec.cooldownUntil && rec.manualConfig.respectCooldown !== false) {
      const cooldownRemainingMs = rec.cooldownUntil - nowMs;
      const jitterMs = Math.floor(Math.random() * 80) + 20;
      const waitMs = Math.min(cooldownRemainingMs + jitterMs, 15000);
      rec.stats.queuedCount += 1;
      rec.stats.waitingInQueue += 1;
      rec.stats.totalQueueWaitMs += waitMs;
      return {
        action: 'WAIT',
        waitMs,
        key: rec.key,
        reason: 'COOLDOWN_ACTIVE',
        effectiveLimit: policy.effectiveLimit,
        remaining: 0,
        detectionStatus: 'COOLDOWN',
        detectionSource: policy.source,
        scope: rec.scope,
        cooldownRemainingMs,
      };
    }

    // 3. Unknown limit -> proceed without inventing artificial limits
    if (policy.effectiveLimit === null) {
      rec.stats.allowedCount += 1;
      rec.lastUpdatedAt = new Date(nowMs).toISOString();
      return {
        action: 'PROCEED',
        waitMs: 0,
        key: rec.key,
        effectiveLimit: null,
        remaining: rec.remaining,
        detectionStatus: 'UNKNOWN',
        detectionSource: policy.source,
        scope: rec.scope,
        cooldownRemainingMs: 0,
      };
    }

    // 4. Token-bucket / sliding-window scheduling
    const { bucket } = this.getBucket(rec, policy, scopeKey);
    if (bucket.tokens > 0) {
      bucket.tokens -= 1;
      rec.remaining = bucket.tokens;
      rec.stats.allowedCount += 1;
      rec.lastUpdatedAt = new Date(nowMs).toISOString();
      return {
        action: 'PROCEED',
        waitMs: 0,
        key: rec.key,
        effectiveLimit: policy.effectiveLimit,
        remaining: bucket.tokens,
        detectionStatus: policy.status,
        detectionSource: policy.source,
        scope: rec.scope,
        cooldownRemainingMs: 0,
      };
    }

    // Budget exhausted -> compute wait until reset/window rollover + anti-burst jitter
    const resetTarget = rec.resetAt && rec.resetAt > nowMs ? rec.resetAt : bucket.windowStartedAt + policy.windowSec * 1000;
    const rawWait = Math.max(100, resetTarget - nowMs);
    const jitter = Math.floor(Math.random() * 120) + 15;
    const waitMs = Math.min(rawWait + jitter, 15000);
    rec.stats.queuedCount += 1;
    rec.stats.waitingInQueue += 1;
    rec.stats.totalQueueWaitMs += waitMs;

    return {
      action: 'WAIT',
      waitMs,
      key: rec.key,
      reason: 'BUDGET_EXHAUSTED',
      effectiveLimit: policy.effectiveLimit,
      remaining: 0,
      detectionStatus: policy.status,
      detectionSource: policy.source,
      scope: rec.scope,
      cooldownRemainingMs: 0,
    };
  }

  recordFeedback({ url, method = 'GET', status = 200, headers = {}, retried = false, queueWaitMs = 0, scopeKey = 'default' }, nowMs = Date.now()) {
    const rec = this.store.getOrCreate({ url, method });
    if (rec.stats.waitingInQueue > 0) {
      rec.stats.waitingInQueue = Math.max(0, rec.stats.waitingInQueue - 1);
    }
    if (retried) rec.stats.retryCount += 1;
    if (queueWaitMs > 0) rec.stats.totalQueueWaitMs += Number(queueWaitMs);

    const parsed = parseRateLimitHeaders(headers, nowMs);

    if (parsed.detected && rec.mode !== 'manual') {
      if (parsed.limit !== null) rec.detectedLimit = parsed.limit;
      if (parsed.remaining !== null) rec.remaining = parsed.remaining;
      if (parsed.resetAt !== null) rec.resetAt = parsed.resetAt;
      if (parsed.windowSec !== null) rec.windowSec = parsed.windowSec;
      if (parsed.retryAfterSec !== null) rec.retryAfterSec = parsed.retryAfterSec;
      if (parsed.scope) rec.scope = parsed.scope;

      rec.detectionSource = parsed.detectionSource;
      rec.confidence = parsed.limit !== null ? 'HIGH' : 'MEDIUM';
      rec.detectionStatus = rec.mode === 'hybrid' && parsed.limit === null && rec.manualConfig.maxRequests ? 'HYBRID' : 'DETECTED';

      // Sync shared bucket remaining count if server reports lower remaining
      const policy = this.getEffectivePolicy(rec);
      if (policy.effectiveLimit !== null && parsed.remaining !== null) {
        const { bucket } = this.getBucket(rec, policy, scopeKey);
        bucket.tokens = Math.min(bucket.tokens ?? parsed.remaining, parsed.remaining);
      }
    } else if (!parsed.detected && rec.mode === 'auto' && status !== 429) {
      if (rec.detectedLimit === null) {
        rec.detectionStatus = 'UNKNOWN';
        rec.detectionSource = 'NONE';
        rec.confidence = 'NONE';
      }
    }

    if (Number(status) === 429) {
      rec.stats.throttled429Count += 1;
      const prev429 = (this.consecutive429ByKey.get(rec.key) || 0) + 1;
      this.consecutive429ByKey.set(rec.key, prev429);

      let cooldownSec = parsed.retryAfterSec;
      let usedJitterBackoff = false;
      if (cooldownSec === null || cooldownSec <= 0) {
        // Only use exponential backoff + jitter when no reliable Retry-After is supplied
        const expSec = Math.min(60, Math.pow(2, Math.min(5, prev429 - 1)));
        const jitterSec = Math.random() * 1.5;
        cooldownSec = Math.ceil(expSec + jitterSec);
        usedJitterBackoff = true;
      }

      rec.retryAfterSec = cooldownSec;
      rec.cooldownUntil = nowMs + cooldownSec * 1000;
      rec.detectionStatus = 'COOLDOWN';
      if (!parsed.detected) {
        rec.detectionSource = usedJitterBackoff ? 'HTTP_429_BACKOFF' : 'RETRY_AFTER_HEADER';
      }
    } else if (Number(status) >= 200 && Number(status) < 400) {
      this.consecutive429ByKey.set(rec.key, 0);
      if (rec.cooldownUntil && nowMs >= rec.cooldownUntil) {
        rec.cooldownUntil = null;
        const policy = this.getEffectivePolicy(rec);
        rec.detectionStatus = policy.status;
      }
    }

    rec.lastUpdatedAt = new Date(nowMs).toISOString();
    this.store.save();
    return rec;
  }

  /**
   * Explicit budget partitioning for distributed K6 workers when running without central coordination.
   */
  partitionBudget(totalLimit, workerCount = 1, workerIndex = 0) {
    const limit = Math.max(0, parseInt(totalLimit, 10) || 0);
    const workers = Math.max(1, parseInt(workerCount, 10) || 1);
    const idx = Math.max(0, Math.min(workers - 1, parseInt(workerIndex, 10) || 0));
    const base = Math.floor(limit / workers);
    const remainder = limit % workers;
    return base + (idx < remainder ? 1 : 0);
  }

  async probeEndpoint({ url, method = 'GET', headers = {} }) {
    const rec = this.store.getOrCreate({ url, method });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      // Single non-aggressive probe using HEAD first (or requested method if not destructive)
      const safeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase())
        ? String(method).toUpperCase()
        : 'HEAD';

      const resp = await fetch(url, {
        method: safeMethod,
        headers,
        signal: controller.signal,
      });

      const respHeaders = {};
      resp.headers.forEach((val, k) => {
        respHeaders[k] = val;
      });

      const updated = this.recordFeedback({
        url,
        method,
        status: resp.status,
        headers: respHeaders,
      });

      return {
        ok: true,
        probedMethod: safeMethod,
        httpStatus: resp.status,
        corsNotice: Object.keys(respHeaders).length === 0 ? 'No readable headers (possible CORS or server omission)' : null,
        endpoint: updated,
      };
    } catch (err) {
      rec.stats.detectionFailures += 1;
      rec.lastUpdatedAt = new Date().toISOString();
      this.store.save();
      return {
        ok: false,
        error: err.message || 'Probe failed',
        endpoint: rec,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  getLiveSnapshot() {
    const now = Date.now();
    const list = this.store.list();

    let totalCapacity = 0;
    let totalRemaining = 0;
    let totalWaiting = 0;
    let total429 = 0;
    let totalRetries = 0;
    let totalDetectionFailures = 0;
    let activeCooldownMs = 0;
    let unknownCount = 0;

    const endpoints = list.map((rec) => {
      const policy = this.getEffectivePolicy(rec);
      const cooldownRemainingMs = rec.cooldownUntil && now < rec.cooldownUntil ? rec.cooldownUntil - now : 0;
      const resetRemainingMs = rec.resetAt && now < rec.resetAt ? rec.resetAt - now : 0;

      if (policy.effectiveLimit !== null) {
        totalCapacity += policy.effectiveLimit;
        totalRemaining += rec.remaining !== null ? rec.remaining : policy.effectiveLimit;
      } else {
        unknownCount += 1;
      }

      totalWaiting += rec.stats.waitingInQueue || 0;
      total429 += rec.stats.throttled429Count || 0;
      totalRetries += rec.stats.retryCount || 0;
      totalDetectionFailures += rec.stats.detectionFailures || 0;
      if (cooldownRemainingMs > activeCooldownMs) activeCooldownMs = cooldownRemainingMs;

      return {
        ...rec,
        effectiveLimit: policy.effectiveLimit,
        rawLimit: policy.rawLimit,
        effectiveStatus: cooldownRemainingMs > 0 ? 'COOLDOWN' : policy.status,
        effectiveSource: policy.source,
        cooldownRemainingSec: Math.ceil(cooldownRemainingMs / 1000),
        resetRemainingSec: Math.ceil(resetRemainingMs / 1000),
      };
    });

    const utilizationPct =
      totalCapacity > 0
        ? Number((((totalCapacity - totalRemaining) / totalCapacity) * 100).toFixed(1))
        : 0;

    return {
      timestamp: new Date(now).toISOString(),
      summary: {
        endpointCount: endpoints.length,
        totalCapacity,
        totalRemaining,
        waitingInQueue: totalWaiting,
        throttled429Count: total429,
        retryCount: totalRetries,
        detectionFailures: totalDetectionFailures,
        activeCooldownSec: Math.ceil(activeCooldownMs / 1000),
        utilizationPct,
        unknownCount,
      },
      endpoints,
    };
  }
}

module.exports = {
  DynamicRateLimitScheduler,
  makeEndpointKey,
};
