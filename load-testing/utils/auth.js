/**
 * Reusable Authentication Module for K6
 * - Login API testing
 * - JWT extraction & expiration tracking
 * - Session token reuse for read-only APIs
 * - Unauthorized (401/403) & invalid credential negative testing
 * - Never logs passwords or raw tokens
 */
import http from 'k6/http';
import { check } from 'k6';
import encoding from 'k6/encoding';
import { getNestedField } from './validators.js';

// Per-VU in-memory token cache
let cachedToken = null;
let cachedTokenExpMs = 0;
let cachedUsername = null;

function decodeJwtExpMs(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return 0;
    const payloadJson = encoding.b64decode(parts[1], 'rawurl', 's');
    const payload = JSON.parse(payloadJson);
    if (payload && typeof payload.exp === 'number') {
      return payload.exp * 1000;
    }
  } catch (_) {
    // Token may be opaque or non-JWT
  }
  return 0;
}

export function extractToken(body, authConfig) {
  if (!body || typeof body !== 'object') return null;
  const primary = getNestedField(body, authConfig.tokenPath || 'accessToken');
  if (typeof primary === 'string' && primary.length > 0) return primary;

  const alts = authConfig.altTokenPaths || ['data.accessToken', 'access_token', 'token'];
  for (const path of alts) {
    const val = getNestedField(body, path);
    if (typeof val === 'string' && val.length > 0) return val;
  }
  return null;
}

export function authenticate(envConfig, credentials, extraTags = {}, baseUrlOverride = null) {
  const authCfg = envConfig.auth || {};
  const targetBase = (baseUrlOverride || envConfig.baseUrl).replace(/\/+$/, '');
  const loginUrl = `${targetBase}${authCfg.loginEndpoint || '/api/auth/login'}`;

  const payload = JSON.stringify({
    email: credentials.email || credentials.username,
    password: credentials.password,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    tags: Object.assign({ api: 'login', module: 'auth' }, extraTags),
    timeout: '15s',
  };

  const res = http.post(loginUrl, payload, params);
  let token = null;

  const ok = check(res, {
    'Auth Login: status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'Auth Login: token or session cookie extracted': (r) => {
      try {
        const body = r.json();
        token = extractToken(body, authCfg);
        if (token) return true;
        // Support HTTP-only cookie sessions (e.g. NestJS cookie auth)
        const hasCookies = r.cookies && Object.keys(r.cookies).length > 0;
        return Boolean(hasCookies && body && (body.success === true || body.data));
      } catch (_) {
        return false;
      }
    },
  });

  if (ok && token) {
    cachedToken = token;
    cachedUsername = credentials.username;
    const jwtExp = decodeJwtExpMs(token);
    // Default fallback TTL: 15 minutes if exp claim is absent
    cachedTokenExpMs = jwtExp > 0 ? jwtExp : Date.now() + 15 * 60 * 1000;
  }

  return { res, token, success: ok };
}

export function authenticateMobileOtp(envConfig, mobile, otp = '123456', languageCode = 'en', extraTags = {}) {
  const authCfg = envConfig.auth || {};
  const sendUrl = `${envConfig.baseUrl}${authCfg.sendOtpEndpoint || '/auth/send-otp'}`;
  const verifyUrl = `${envConfig.baseUrl}${authCfg.verifyOtpEndpoint || '/auth/verify-otp'}`;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };

  const sendRes = http.post(sendUrl, JSON.stringify({ mobile }), {
    headers,
    tags: Object.assign({ api: 'send-otp', module: 'auth-mobile' }, extraTags),
    timeout: '15s',
  });

  let resolvedOtp = otp;
  try {
    const sb = sendRes.json();
    const devOtp = (sb && sb.otp) || (sb && sb.data && sb.data.otp);
    if (devOtp) resolvedOtp = String(devOtp);
  } catch (_) {}

  const verifyRes = http.post(verifyUrl, JSON.stringify({ mobile, otp: resolvedOtp, languageCode }), {
    headers,
    tags: Object.assign({ api: 'verify-otp', module: 'auth-mobile' }, extraTags),
    timeout: '15s',
  });

  let token = null;
  const ok = check(verifyRes, {
    'Mobile OTP Verify: status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'Mobile OTP Verify: token or session cookie extracted': (r) => {
      try {
        const body = r.json();
        token = extractToken(body, authCfg);
        if (token) return true;
        const hasCookies = r.cookies && Object.keys(r.cookies).length > 0;
        return Boolean(hasCookies && body && (body.success === true || body.data));
      } catch (_) {
        return false;
      }
    },
  });

  if (ok && token) {
    cachedToken = token;
    cachedUsername = mobile;
    const jwtExp = decodeJwtExpMs(token);
    cachedTokenExpMs = jwtExp > 0 ? jwtExp : Date.now() + 15 * 60 * 1000;
  }

  return { sendRes, verifyRes, token, success: ok };
}

export function getOrRefreshToken(envConfig, credentials, reuseSession = true, baseUrlOverride = null) {
  if (__ENV.API_BEARER_TOKEN) {
    return __ENV.API_BEARER_TOKEN;
  }

  const refreshBufferMs = ((envConfig.auth && envConfig.auth.refreshBeforeSeconds) || 60) * 1000;
  const isSameUser = cachedUsername === credentials.username;
  const isValid = cachedToken && Date.now() + refreshBufferMs < cachedTokenExpMs;

  if (reuseSession && isSameUser && isValid) {
    return cachedToken;
  }

  const result = authenticate(envConfig, credentials, {}, baseUrlOverride);
  return result.token;
}

export function clearCachedToken() {
  cachedToken = null;
  cachedTokenExpMs = 0;
  cachedUsername = null;
}

export function testUnauthorizedAccess(envConfig, apiConfig) {
  const baseUrl = (apiConfig.baseUrl || envConfig.baseUrl).replace(/\/+$/, '');
  const url = `${baseUrl}${apiConfig.endpoint}`;
  const method = (apiConfig.method || 'GET').toUpperCase();

  const resNoAuth = http.request(method, url, null, {
    headers: { Accept: 'application/json' },
    responseCallback: http.expectedStatuses(401, 403),
    tags: { api: apiConfig.id, module: 'auth-negative', case: 'missing-token' },
  });

  const resInvalidAuth = http.request(method, url, null, {
    headers: {
      Accept: 'application/json',
      Authorization: 'Bearer invalid.jwt.token',
    },
    responseCallback: http.expectedStatuses(401, 403),
    tags: { api: apiConfig.id, module: 'auth-negative', case: 'invalid-token' },
  });

  check(resNoAuth, {
    [`${apiConfig.name} (no token): rejected with 401/403`]: (r) => r.status === 401 || r.status === 403,
  });

  check(resInvalidAuth, {
    [`${apiConfig.name} (invalid token): rejected with 401/403`]: (r) => r.status === 401 || r.status === 403,
  });

  return { resNoAuth, resInvalidAuth };
}

export function testInvalidCredentials(envConfig) {
  const authCfg = envConfig.auth || {};
  const loginUrl = `${envConfig.baseUrl}${authCfg.loginEndpoint || '/api/auth/login'}`;
  const payload = JSON.stringify({
    email: 'nonexistent.perf.user@invalid.test',
    password: 'WrongPassword_000!',
  });

  const res = http.post(loginUrl, payload, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    responseCallback: http.expectedStatuses(400, 401),
    tags: { api: 'login', module: 'auth-negative', case: 'invalid-credentials' },
  });

  check(res, {
    'Auth Negative (invalid credentials): rejected with 400/401': (r) =>
      r.status === 400 || r.status === 401,
  });

  return res;
}
