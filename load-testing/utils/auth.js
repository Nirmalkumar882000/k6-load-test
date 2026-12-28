/**
 * Reusable Multi-User Authentication & Token Lifecycle Module for K6
 * - Independent per-user token & session store (Map<userKey, Session>)
 * - JWT extraction, expiration decoding, and proactive token refresh
 * - Automatic 401 refresh / re-authentication and 403 Forbidden tracking
 * - Supports 100+ concurrent virtual users with zero shared tokens
 * - Never logs passwords or raw tokens
 */
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import encoding from 'k6/encoding';
import { getNestedField } from './validators.js';

export const authLoginsSuccessCounter = new Counter('auth_logins_success');
export const authLoginsFailedCounter = new Counter('auth_logins_failed');
export const authTokenRefreshesCounter = new Counter('auth_token_refreshes');
export const authRefreshFailuresCounter = new Counter('auth_refresh_failures');
export const authUnauthorized401Counter = new Counter('auth_unauthorized_401');
export const authForbidden403Counter = new Counter('auth_forbidden_403');

// Isolated per-user session map inside each VU (never shared across user identities)
const userSessions = new Map();

function getUserKey(credentials = {}) {
  return String(
    credentials.email ||
    credentials.mobile ||
    credentials.username ||
    `vu-${__VU}`
  );
}

export function decodeJwtExpMs(token) {
  try {
    const parts = String(token || '').split('.');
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

export function extractToken(body, authConfig = {}) {
  if (!body || typeof body !== 'object') return null;
  const customPaths = String(authConfig.tokenPath || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const paths = [
    ...customPaths,
    ...(authConfig.altTokenPaths || ['accessToken', 'data.accessToken', 'access_token', 'data.access_token', 'token', 'data.token']),
  ];
  for (const path of paths) {
    const val = getNestedField(body, path);
    if (typeof val === 'string' && val.length > 0) return val;
  }
  return null;
}

export function extractRefreshToken(body, authConfig = {}) {
  if (!body || typeof body !== 'object') return null;
  const customPaths = String(authConfig.refreshTokenPath || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const paths = [
    ...customPaths,
    'refreshToken',
    'data.refreshToken',
    'refresh_token',
    'data.refresh_token',
  ];
  for (const path of paths) {
    const val = getNestedField(body, path);
    if (typeof val === 'string' && val.length > 0) return val;
  }
  return null;
}

export function authenticate(envConfig, credentials, extraTags = {}, baseUrlOverride = null, dynamicAuth = null) {
  const authCfg = Object.assign({}, envConfig.auth || {}, dynamicAuth || {});
  const targetBase = (baseUrlOverride || envConfig.baseUrl || '').replace(/\/+$/, '');
  const loginUrl = authCfg.loginUrl || `${targetBase}${authCfg.loginEndpoint || '/api/auth/login'}`;
  const userKey = getUserKey(credentials);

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
  let refreshToken = null;

  const ok = check(res, {
    'Auth Login: status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'Auth Login: token or session cookie extracted': (r) => {
      try {
        const body = r.json();
        token = extractToken(body, authCfg);
        refreshToken = extractRefreshToken(body, authCfg);
        if (token) return true;
        const hasCookies = r.cookies && Object.keys(r.cookies).length > 0;
        return Boolean(hasCookies && body && (body.success === true || body.data));
      } catch (_) {
        return false;
      }
    },
  });

  if (ok) {
    authLoginsSuccessCounter.add(1);
    const jwtExp = token ? decodeJwtExpMs(token) : 0;
    const expMs = jwtExp > 0 ? jwtExp : Date.now() + 15 * 60 * 1000;
    userSessions.set(userKey, {
      userKey,
      accessToken: token,
      refreshToken,
      expMs,
      status: 'AUTHENTICATED',
      lastAuthAt: Date.now(),
      refreshCount: (userSessions.get(userKey)?.refreshCount || 0),
    });
  } else {
    authLoginsFailedCounter.add(1);
    if (res.status === 401) authUnauthorized401Counter.add(1);
    if (res.status === 403) authForbidden403Counter.add(1);
    userSessions.set(userKey, {
      userKey,
      accessToken: null,
      refreshToken: null,
      expMs: 0,
      status: res.status === 403 ? 'FORBIDDEN' : 'AUTH_FAILED',
      lastAuthAt: Date.now(),
      refreshCount: 0,
    });
  }

  return { res, token, refreshToken, success: ok, userKey };
}

export function refreshAccessToken(envConfig, credentials, dynamicAuth = null, baseUrlOverride = null) {
  const authCfg = Object.assign({}, envConfig.auth || {}, dynamicAuth || {});
  const userKey = getUserKey(credentials);
  const session = userSessions.get(userKey);
  const targetBase = (baseUrlOverride || envConfig.baseUrl || '').replace(/\/+$/, '');
  const refreshUrl = authCfg.refreshUrl || (authCfg.refreshEndpoint ? `${targetBase}${authCfg.refreshEndpoint}` : null);

  if (!session || !session.refreshToken || !refreshUrl) {
    return { success: false, token: null, reason: 'NO_REFRESH_CONFIG' };
  }

  const res = http.post(
    refreshUrl,
    JSON.stringify({ refreshToken: session.refreshToken, refresh_token: session.refreshToken }),
    {
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      tags: { api: 'refresh-token', module: 'auth-refresh' },
      timeout: '15s',
    }
  );

  let newToken = null;
  let newRefresh = session.refreshToken;
  if (res.status === 200 || res.status === 201) {
    try {
      const body = res.json();
      newToken = extractToken(body, authCfg);
      const rotated = extractRefreshToken(body, authCfg);
      if (rotated) newRefresh = rotated;
    } catch (_) {}
  }

  if (newToken) {
    authTokenRefreshesCounter.add(1);
    const jwtExp = decodeJwtExpMs(newToken);
    userSessions.set(userKey, {
      ...session,
      accessToken: newToken,
      refreshToken: newRefresh,
      expMs: jwtExp > 0 ? jwtExp : Date.now() + 15 * 60 * 1000,
      status: 'REFRESHED',
      lastRefreshAt: Date.now(),
      refreshCount: (session.refreshCount || 0) + 1,
    });
    return { success: true, token: newToken };
  }

  authRefreshFailuresCounter.add(1);
  if (res.status === 401) authUnauthorized401Counter.add(1);
  if (res.status === 403) authForbidden403Counter.add(1);
  return { success: false, token: null, status: res.status };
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
  let refreshToken = null;
  const ok = check(verifyRes, {
    'Mobile OTP Verify: status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'Mobile OTP Verify: token or session cookie extracted': (r) => {
      try {
        const body = r.json();
        token = extractToken(body, authCfg);
        refreshToken = extractRefreshToken(body, authCfg);
        if (token) return true;
        const hasCookies = r.cookies && Object.keys(r.cookies).length > 0;
        return Boolean(hasCookies && body && (body.success === true || body.data));
      } catch (_) {
        return false;
      }
    },
  });

  if (ok && token) {
    authLoginsSuccessCounter.add(1);
    const jwtExp = decodeJwtExpMs(token);
    userSessions.set(String(mobile), {
      userKey: String(mobile),
      accessToken: token,
      refreshToken,
      expMs: jwtExp > 0 ? jwtExp : Date.now() + 15 * 60 * 1000,
      status: 'AUTHENTICATED',
      lastAuthAt: Date.now(),
      refreshCount: 0,
    });
  } else if (!ok) {
    authLoginsFailedCounter.add(1);
  }

  return { sendRes, verifyRes, token, success: ok };
}

export function getOrRefreshToken(envConfig, credentials, reuseSession = true, baseUrlOverride = null, dynamicAuth = null) {
  if (__ENV.API_BEARER_TOKEN) {
    return __ENV.API_BEARER_TOKEN;
  }

  const userKey = getUserKey(credentials);
  const session = userSessions.get(userKey);
  const refreshBufferMs = ((envConfig.auth && envConfig.auth.refreshBeforeSeconds) || 60) * 1000;

  if (reuseSession && session && session.accessToken) {
    if (Date.now() + refreshBufferMs < session.expMs) {
      return session.accessToken;
    }
    // Proactive refresh when token is about to expire
    const refreshed = refreshAccessToken(envConfig, credentials, dynamicAuth, baseUrlOverride);
    if (refreshed.success && refreshed.token) {
      return refreshed.token;
    }
  }

  const result = authenticate(envConfig, credentials, {}, baseUrlOverride, dynamicAuth);
  return result.token;
}

export function handleUnauthorizedAndRefresh(envConfig, credentials, dynamicAuth = null, baseUrlOverride = null) {
  const refreshed = refreshAccessToken(envConfig, credentials, dynamicAuth, baseUrlOverride);
  if (refreshed.success && refreshed.token) {
    return { token: refreshed.token, status: 'REFRESHED' };
  }
  const reLogin = authenticate(envConfig, credentials, { reason: '401-reauth' }, baseUrlOverride, dynamicAuth);
  if (reLogin.success && reLogin.token) {
    return { token: reLogin.token, status: 'REAUTHENTICATED' };
  }
  return { token: null, status: 'AUTH_FAILED' };
}

export function getUserSessionStatus(credentials) {
  const session = userSessions.get(getUserKey(credentials));
  return session ? session.status : 'NONE';
}

export function clearCachedToken(credentials = null) {
  if (credentials) {
    userSessions.delete(getUserKey(credentials));
  } else {
    userSessions.clear();
  }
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
