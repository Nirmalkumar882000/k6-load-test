'use strict';

const { sendJson, readBody } = require('../utils/http.util');
const cache = require('../services/fleetmate-token-cache.service');
const auth = require('../services/fleetmate-auth.service');

const MAX_USERS = 1000;

/** GET /api/fleetmate/tokens/status — counts and expiry only, never token values. */
function status(req, res) {
  return sendJson(res, 200, cache.getStatus());
}

/**
 * POST /api/fleetmate/tokens/ensure
 * body: { baseUrl, users: [{ mobile, otp }] }
 * Ensures each user has a usable token in the cache. Response carries no tokens.
 */
async function ensure(req, res) {
  const body = await readBody(req);
  const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : '';
  if (!/^https:\/\/[^\s]+$/.test(baseUrl)) {
    return sendJson(res, 400, { error: 'baseUrl must be an https URL' });
  }
  const users = Array.isArray(body.users) ? body.users : [];
  if (users.length === 0) return sendJson(res, 400, { error: 'users is required' });
  if (users.length > MAX_USERS) return sendJson(res, 400, { error: `at most ${MAX_USERS} users per call` });

  const clean = [];
  for (const u of users) {
    const mobile = String(u.mobile || '').trim();
    const otp = String(u.otp || '').trim();
    if (!/^[6-9]\d{9}$/.test(mobile)) return sendJson(res, 400, { error: `invalid mobile: ${mobile}` });
    if (!/^\d{4,8}$/.test(otp)) return sendJson(res, 400, { error: `invalid otp for ${mobile}` });
    clean.push({ mobile, otp });
  }

  const result = await auth.ensureTokens(baseUrl, clean);
  return sendJson(res, 200, { ...result, cache: cache.getStatus().total });
}

module.exports = { status, ensure };
