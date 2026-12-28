'use strict';

/**
 * Dynamic HTTP Rate-Limit Header Parser & Normalizer
 * Supports:
 * - Standard IETF RateLimit-Limit / RateLimit-Remaining / RateLimit-Reset / RateLimit-Policy
 * - Legacy X-RateLimit-Limit / X-RateLimit-Remaining / X-RateLimit-Reset
 * - Retry-After (integer seconds or HTTP-date)
 * - Explicit scope headers (X-RateLimit-Scope / RateLimit-Scope)
 *
 * Engineering rules:
 * - Never assume a rate limit from HTTP 200 alone.
 * - Never assume scope unless server explicitly identifies it or user configures it.
 * - Handle missing/malformed headers gracefully.
 */

function normalizeHeaders(rawHeaders = {}) {
  const map = {};
  if (!rawHeaders || typeof rawHeaders !== 'object') return map;
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (v === undefined || v === null) continue;
    map[String(k).toLowerCase()] = Array.isArray(v) ? String(v[0]) : String(v);
  }
  return map;
}

function parsePositiveInt(val) {
  if (val === undefined || val === null) return null;
  const str = String(val).trim();
  if (!str) return null;
  // Handle IETF structured header e.g. "100;w=60" -> leading integer
  const match = str.match(/^(\d+)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function parsePolicyWindow(policyStr) {
  if (!policyStr) return null;
  const match = String(policyStr).match(/w=(\d+)/i);
  if (!match) return null;
  const sec = Number(match[1]);
  return Number.isFinite(sec) && sec > 0 ? sec : null;
}

function parseResetTimestamp(resetVal, nowMs = Date.now()) {
  if (resetVal === undefined || resetVal === null) return null;
  const raw = String(resetVal).trim();
  if (!raw) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    const parsedDate = Date.parse(raw);
    return Number.isFinite(parsedDate) ? parsedDate : null;
  }
  // Heuristic: >= 1e12 is epoch ms, >= 1e9 is epoch sec, smaller is delta seconds
  if (num >= 1e12) return Math.round(num);
  if (num >= 1e9) return Math.round(num * 1000);
  return Math.round(nowMs + num * 1000);
}

function parseRetryAfterSeconds(retryVal, nowMs = Date.now()) {
  if (retryVal === undefined || retryVal === null) return null;
  const raw = String(retryVal).trim();
  if (!raw) return null;
  const num = Number(raw);
  if (Number.isFinite(num) && num >= 0) {
    return Math.ceil(num);
  }
  const targetMs = Date.parse(raw);
  if (Number.isFinite(targetMs)) {
    return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
  }
  return null;
}

function parseScope(h) {
  const raw = h['ratelimit-scope'] || h['x-ratelimit-scope'];
  if (!raw) return null;
  const norm = raw.trim().toLowerCase();
  if (['ip', 'user', 'api_key', 'apikey', 'global'].includes(norm)) {
    return norm === 'apikey' ? 'api_key' : norm;
  }
  return null;
}

function parseRateLimitHeaders(rawHeaders, nowMs = Date.now()) {
  const h = normalizeHeaders(rawHeaders);

  const stdLimit = parsePositiveInt(h['ratelimit-limit']);
  const stdRemaining = parsePositiveInt(h['ratelimit-remaining']);
  const stdReset = parseResetTimestamp(h['ratelimit-reset'], nowMs);
  const stdWindow = parsePolicyWindow(h['ratelimit-policy']);

  const xLimit = parsePositiveInt(h['x-ratelimit-limit']);
  const xRemaining = parsePositiveInt(h['x-ratelimit-remaining']);
  const xReset = parseResetTimestamp(h['x-ratelimit-reset'], nowMs);
  const xWindow = parsePositiveInt(h['x-ratelimit-window']);

  const retryAfterSec = parseRetryAfterSeconds(h['retry-after'], nowMs);
  const explicitScope = parseScope(h);

  const hasStandard = stdLimit !== null || stdRemaining !== null || stdReset !== null;
  const hasX = xLimit !== null || xRemaining !== null || xReset !== null;

  let detectionSource = 'NONE';
  if (hasStandard) detectionSource = 'STANDARD_HEADERS';
  else if (hasX) detectionSource = 'X_RATELIMIT_HEADERS';
  else if (retryAfterSec !== null) detectionSource = 'RETRY_AFTER_HEADER';

  const limit = stdLimit !== null ? stdLimit : xLimit;
  const remaining = stdRemaining !== null ? stdRemaining : xRemaining;
  const resetAt = stdReset !== null ? stdReset : xReset;
  const windowSec = stdWindow !== null ? stdWindow : xWindow;

  const detected = limit !== null || remaining !== null || resetAt !== null || retryAfterSec !== null;

  return {
    detected,
    detectionSource,
    limit,
    remaining,
    resetAt,
    windowSec,
    retryAfterSec,
    scope: explicitScope, // null if server did not explicitly identify scope
  };
}

module.exports = {
  parseRateLimitHeaders,
  parseRetryAfterSeconds,
  parseResetTimestamp,
  normalizeHeaders,
};
