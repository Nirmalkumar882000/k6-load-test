'use strict';

/**
 * Project profiles: load-testing/config/auth-profiles/*.json.
 * A profile holds public URLs and paths only (no credentials, tokens or OTP values).
 * The UI lists them, lets a user create / edit / delete one, and reads them to fill a login flow
 * and the endpoint picker.
 */

const fs = require('fs');
const path = require('path');

const PROFILE_DIR = path.resolve(__dirname, '..', '..', 'load-testing', 'config', 'auth-profiles');

const ENV_KEYS = ['dev', 'uat', 'staging', 'production'];
const PATH_KEYS = ['otpRequest', 'otpVerify', 'refresh', 'protected', 'dashboard', 'emailLogin'];
const BODY_KEYS = ['otpRequest', 'otpVerify', 'emailLogin', 'protected', 'refresh'];
const MAX_BODY_CHARS = 4000;
const LOGIN_TYPES = ['otp', 'email'];
const TOKEN_HANDLING = ['bearer', 'cookie', 'session'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const ID_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
const BUILT_IN_IDS = ['fleetmate'];
const MAX_ENDPOINTS = 2000;

function listProfiles() {
  if (!fs.existsSync(PROFILE_DIR)) return [];
  return fs
    .readdirSync(PROFILE_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(PROFILE_DIR, f), 'utf8'));
      } catch {
        return null;
      }
    })
    .filter((p) => p && p.id && p.name);
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

// Accepts an origin, optionally with a path prefix. Rejects credentials and query strings.
function cleanBaseUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return { value: null };
  let u;
  try {
    u = new URL(text);
  } catch {
    return { error: `"${text}" is not a valid URL` };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { error: `"${text}" must start with http:// or https://` };
  if (u.username || u.password) return { error: 'A URL must not contain a username or password' };
  if (u.search || u.hash) return { error: 'A base URL must not contain a query string or #fragment' };
  return { value: u.origin + u.pathname.replace(/\/+$/, '') };
}

function cleanPath(raw) {
  const text = String(raw || '').trim();
  if (!text) return { value: null };
  if (!text.startsWith('/') || /\s/.test(text) || text.length > 300) {
    return { error: `"${text}" must start with / and contain no spaces` };
  }
  return { value: text };
}

/** Validates the user's input and returns a clean profile object, or { error }. */
function sanitizeProfile(input) {
  const body = input && typeof input === 'object' ? input : {};
  const name = String(body.name || '').trim().slice(0, 60);
  if (!name) return { error: 'Project name is required' };

  const id = body.id ? String(body.id).trim() : slugify(name);
  if (!ID_RE.test(id)) return { error: 'Project id may only use lowercase letters, numbers and dashes' };

  const loginType = LOGIN_TYPES.includes(body.loginType) ? body.loginType : 'otp';
  const tokenHandling = TOKEN_HANDLING.includes(body.tokenHandling) ? body.tokenHandling : 'bearer';

  const environments = {};
  for (const key of ENV_KEYS) {
    const raw = body.environments && body.environments[key] && body.environments[key].baseUrl;
    const res = cleanBaseUrl(raw);
    if (res.error) return { error: `${key}: ${res.error}` };
    if (res.value) environments[key] = { baseUrl: res.value };
  }
  if (Object.keys(environments).length === 0) return { error: 'Enter a base URL for at least one environment' };

  const paths = {};
  for (const key of PATH_KEYS) {
    const res = cleanPath(body.paths && body.paths[key]);
    if (res.error) return { error: `${key}: ${res.error}` };
    if (res.value) paths[key] = res.value;
  }

  // Request body and extracted values for each login step. Each one must be valid JSON text.
  const bodies = {};
  for (const key of BODY_KEYS) {
    const src = body.bodies && body.bodies[key];
    if (!src || typeof src !== 'object') continue;
    const entry = {};
    for (const field of ['payload', 'extract']) {
      const text = typeof src[field] === 'string' ? src[field].trim() : '';
      if (!text) continue;
      if (text.length > MAX_BODY_CHARS) return { error: `${key} ${field}: too long (max ${MAX_BODY_CHARS} characters)` };
      try {
        JSON.parse(text);
      } catch {
        return { error: `${key} ${field}: is not valid JSON` };
      }
      entry[field] = text;
    }
    if (Object.keys(entry).length) bodies[key] = entry;
  }

  const endpoints = [];
  const seen = new Set();
  for (const ep of Array.isArray(body.endpoints) ? body.endpoints : []) {
    const method = String((ep && ep.method) || 'GET').toUpperCase();
    const res = cleanPath(ep && ep.path);
    if (!METHODS.includes(method) || res.error || !res.value) continue;
    const key = `${method} ${res.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    endpoints.push({ module: String((ep && ep.module) || '').trim().slice(0, 40) || 'general', method, path: res.value });
    if (endpoints.length >= MAX_ENDPOINTS) break;
  }

  return {
    profile: {
      id,
      name,
      loginType,
      tokenHandling,
      environments,
      paths,
      bodies,
      endpoints,
      notes: 'Public URLs and paths only. Credentials and fixed OTP values never go in this file.',
    },
  };
}

function saveProfile(input) {
  const result = sanitizeProfile(input);
  if (result.error) return { ok: false, error: result.error };
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  fs.writeFileSync(path.join(PROFILE_DIR, `${result.profile.id}.json`), JSON.stringify(result.profile, null, 2) + '\n', 'utf8');
  return { ok: true, profile: result.profile };
}

function deleteProfile(id) {
  const clean = String(id || '').trim();
  if (!ID_RE.test(clean)) return { ok: false, error: 'Invalid project id' };
  if (BUILT_IN_IDS.includes(clean)) return { ok: false, error: 'This is a built-in project and cannot be deleted' };
  const file = path.join(PROFILE_DIR, `${clean}.json`);
  if (!fs.existsSync(file)) return { ok: false, error: 'Project not found' };
  fs.unlinkSync(file);
  return { ok: true };
}

const MAX_SPEC_BYTES = 5 * 1024 * 1024;

/**
 * Downloads an OpenAPI / Swagger document with one GET so the browser can read it
 * (the browser itself could be blocked by CORS). Public http(s) URLs only, no credentials.
 */
async function fetchSpec(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    return { ok: false, error: 'Enter a valid URL' };
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'The URL must start with http:// or https://' };
  if (u.username || u.password) return { ok: false, error: 'A URL must not contain a username or password' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(u, { method: 'GET', headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) return { ok: false, error: `The server answered ${res.status}. If it needs a login, upload the file instead` };
    const text = await res.text();
    if (text.length > MAX_SPEC_BYTES) return { ok: false, error: 'The document is larger than 5 MB' };
    return { ok: true, text };
  } catch (err) {
    return { ok: false, error: err.name === 'AbortError' ? 'The server did not answer within 10 seconds' : `Could not fetch: ${err.message}` };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { listProfiles, saveProfile, deleteProfile, sanitizeProfile, fetchSpec, PROFILE_DIR };
