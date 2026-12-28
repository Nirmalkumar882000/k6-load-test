'use strict';

/**
 * Logs synthetic Fleet Mate users in through the OTP flow and refreshes them,
 * writing results to the token cache. Endpoints follow the Fleet Mate backend:
 *   POST {base}/api/v1/auth/otp/request  { channel: 'sms', phone }      → data.challengeId
 *   POST {base}/api/v1/auth/otp/verify   { challengeId, code, platform } → data.accessToken, data.refreshToken
 *   POST {base}/api/v1/auth/token/refresh { refreshToken, platform }    → data.accessToken, data.refreshToken
 * Responses are wrapped as { success, data }. Lifetimes come from `expiresIn`
 * when present; otherwise the 15-minute access default is assumed.
 */

const cache = require('./fleetmate-token-cache.service');

const DEFAULT_ACCESS_MS = 15 * 60 * 1000;
const REFRESH_TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // conservative: dev may use 7d

function apiUrl(base, route) {
  return `${String(base).replace(/\/+$/, '')}/api/v1${route}`;
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

function sessionFrom(json, nowMs) {
  const data = (json && json.data) || {};
  if (!data.accessToken || !data.refreshToken) return null;
  const expiresInSec = Number(data.expiresIn);
  const accessMs = Number.isFinite(expiresInSec) && expiresInSec > 0 ? expiresInSec * 1000 : DEFAULT_ACCESS_MS;
  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    accessExpiresAt: new Date(nowMs + accessMs).toISOString(),
    refreshIssuedAt: new Date(nowMs).toISOString(),
  };
}

async function loginWithOtp(base, mobile, otp) {
  const now = Date.now();
  const req = await postJson(apiUrl(base, '/auth/otp/request'), { channel: 'sms', phone: mobile });
  const challengeId = req.json && req.json.data && req.json.data.challengeId;
  if (req.status >= 300 || !challengeId) {
    return { ok: false, step: 'send-otp', status: req.status, reason: 'no challengeId' };
  }
  const ver = await postJson(apiUrl(base, '/auth/otp/verify'), {
    challengeId,
    code: String(otp),
    platform: 'unknown',
  });
  const session = ver.status < 300 ? sessionFrom(ver.json, now) : null;
  if (!session) {
    const status = (ver.json && ver.json.data && ver.json.data.status) || null;
    return { ok: false, step: 'verify-otp', status: ver.status, reason: status || 'no tokens in response' };
  }
  return { ok: true, session };
}

async function refreshSession(base, entry) {
  const now = Date.now();
  if (!entry || !entry.refreshToken) return { ok: false, reason: 'no refresh token' };
  if (entry.refreshIssuedAt && now - Date.parse(entry.refreshIssuedAt) > REFRESH_TOKEN_MAX_AGE_MS) {
    return { ok: false, reason: 'refresh token older than 7 days' };
  }
  const res = await postJson(apiUrl(base, '/auth/token/refresh'), {
    refreshToken: entry.refreshToken,
    platform: 'unknown',
  });
  const session = res.status < 300 ? sessionFrom(res.json, now) : null;
  if (!session) return { ok: false, reason: `refresh failed (HTTP ${res.status})` };
  return { ok: true, session };
}

/**
 * Makes sure one user has a usable access token and returns a summary.
 * Order: valid cached access token → refresh → OTP login. Tokens never leave this module
 * except through the cache file.
 */
async function ensureUserToken(base, { mobile, otp }) {
  const entry = cache.getEntry(mobile);
  if (cache.isAccessValid(entry)) {
    return { mobile, action: 'reused', accessValid: true };
  }

  const refreshed = await refreshSession(base, entry).catch((e) => ({ ok: false, reason: e.message }));
  if (refreshed.ok) {
    // Keep the original login time: the refresh-token age limit is measured from login, not from the last rotation.
    cache.setEntry(mobile, { ...refreshed.session, refreshIssuedAt: entry.refreshIssuedAt || refreshed.session.refreshIssuedAt });
    return { mobile, action: 'refreshed', accessValid: true };
  }

  const login = await loginWithOtp(base, mobile, otp).catch((e) => ({ ok: false, step: 'network', reason: e.message }));
  if (login.ok) {
    cache.setEntry(mobile, login.session);
    return { mobile, action: 'logged-in', accessValid: true, refreshFailure: refreshed.reason };
  }
  return { mobile, action: 'failed', accessValid: false, step: login.step, reason: login.reason, refreshFailure: refreshed.reason };
}

/** Runs users one at a time: refresh tokens are single-use, so concurrent refreshes of one row would race. */
async function ensureTokens(base, users) {
  const results = [];
  for (const u of users) {
    results.push(await ensureUserToken(base, u));
  }
  const counts = results.reduce((acc, r) => {
    acc[r.action] = (acc[r.action] || 0) + 1;
    return acc;
  }, {});
  return { total: results.length, counts, results };
}

module.exports = { ensureTokens, ensureUserToken, loginWithOtp, refreshSession };
