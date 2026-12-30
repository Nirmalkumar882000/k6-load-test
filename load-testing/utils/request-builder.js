/**
 * Reusable Request Builder & Executor for K6
 * Dynamically builds HTTP requests from JSON API configs, tracks granular
 * HTTP status code distribution, timing breakdowns, connection reuse, and validates responses.
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import {
  getOrRefreshToken,
  handleUnauthorizedAndRefresh,
  getUserSessionStatus,
  authUnauthorized401Counter,
  authForbidden403Counter,
} from './auth.js';
import { validateApiResponse } from './validators.js';

// Granular HTTP status code counters
export const status200Counter = new Counter('http_status_200');
export const status201Counter = new Counter('http_status_201');
export const status400Counter = new Counter('http_status_400');
export const status401Counter = new Counter('http_status_401');
export const status403Counter = new Counter('http_status_403');
export const status404Counter = new Counter('http_status_404');
export const status408Counter = new Counter('http_status_408');
export const status429Counter = new Counter('http_status_429');
export const status500Counter = new Counter('http_status_500');
export const status502Counter = new Counter('http_status_502');
export const status503Counter = new Counter('http_status_503');
export const statusOtherCounter = new Counter('http_status_other');

// Legacy/transport error counters
export const err400Counter = new Counter('http_errors_400');
export const err401Counter = new Counter('http_errors_401');
export const err403Counter = new Counter('http_errors_403');
export const err404Counter = new Counter('http_errors_404');
export const err429Counter = new Counter('http_errors_429');
export const err500Counter = new Counter('http_errors_500');
export const errTimeoutCounter = new Counter('http_errors_timeout');
export const errConnectionCounter = new Counter('http_errors_connection');

// Timing & connection metrics
export const apiDurationTrend = new Trend('api_response_duration', true);
export const apiSuccessDurationTrend = new Trend('api_success_duration', true);
export const apiFailedDurationTrend = new Trend('api_failed_duration', true);
export const apiDnsLookupTrend = new Trend('api_dns_lookup', true);
export const newConnectionsCounter = new Counter('http_new_connections');
export const rateLimitRetriesCounter = new Counter('rate_limit_retries');
export const rateLimitQueueWaitTrend = new Trend('rate_limit_queue_wait_ms', true);
export const rateLimitQueuedCounter = new Counter('rate_limit_queued_requests');

let sampledErrorsCount = 0;
let sampledResponsesCount = 0;
const seenSampleKeys = new Set();
let traceCount = 0;
const TRACE_ENABLED = __ENV.K6_TRACE === 'true';
const TRACE_LIMIT = __ENV.K6_TRACE_LIMIT ? parseInt(__ENV.K6_TRACE_LIMIT, 10) : 50;

function sanitizeMessage(text) {
  if (!text) return '';
  return String(text)
    .replace(/(password|token|accessToken|refreshToken|authorization|cookie|secret)["']?\s*[:=]\s*["']?[^"',}\s]+/gi, '$1:[REDACTED]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]')
    .slice(0, 240);
}

function buildUrl(baseUrl, endpoint, queryParams) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  let url = `${cleanBase}${cleanEndpoint}`;

  if (queryParams && typeof queryParams === 'object') {
    const pairs = [];
    for (const key of Object.keys(queryParams)) {
      const val = queryParams[key];
      if (val !== undefined && val !== null && val !== '') {
        pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
      }
    }
    if (pairs.length > 0) {
      url += (url.includes('?') ? '&' : '?') + pairs.join('&');
    }
  }
  return url;
}

function recordStatusAndErrors(res, expectedStatuses) {
  if (!res) return false;
  const status = res.status;

  if (status === 200) status200Counter.add(1);
  else if (status === 201) status201Counter.add(1);
  else if (status === 400) { status400Counter.add(1); err400Counter.add(1); }
  else if (status === 401) { status401Counter.add(1); err401Counter.add(1); }
  else if (status === 403) { status403Counter.add(1); err403Counter.add(1); }
  else if (status === 404) { status404Counter.add(1); err404Counter.add(1); }
  else if (status === 408) { status408Counter.add(1); errTimeoutCounter.add(1); }
  else if (status === 429) { status429Counter.add(1); err429Counter.add(1); }
  else if (status === 500) { status500Counter.add(1); err500Counter.add(1); }
  else if (status === 502) { status502Counter.add(1); err500Counter.add(1); }
  else if (status === 503) { status503Counter.add(1); err500Counter.add(1); }
  else if (status === 0) {
    const errText = String(res.error || '').toLowerCase();
    if (errText.includes('timeout') || errText.includes('deadline')) {
      errTimeoutCounter.add(1);
    } else {
      errConnectionCounter.add(1);
    }
  } else {
    statusOtherCounter.add(1);
    if (status >= 500) err500Counter.add(1);
  }

  const isSuccess = expectedStatuses.includes(status);
  if (isSuccess) {
    apiSuccessDurationTrend.add(res.timings.duration);
  } else {
    apiFailedDurationTrend.add(res.timings.duration);
    if (sampledErrorsCount < 5 && __VU <= 5) {
      sampledErrorsCount += 1;
      let msg = res.error || '';
      if (!msg && typeof res.body === 'string') {
        try {
          const parsed = JSON.parse(res.body);
          msg = parsed.message || parsed.error || res.body;
        } catch (_) {
          msg = res.body;
        }
      }
      console.error(`[K6_ERR_SAMPLE] ${JSON.stringify({ status, message: sanitizeMessage(msg) })}`);
    }
  }
  return isSuccess;
}

export function executeApiRequest(apiConfig, envConfig, userCredentials, overrides = {}) {
  const baseUrl = overrides.baseUrl || apiConfig.baseUrl || envConfig.baseUrl;
  const queryParams = Object.assign({}, apiConfig.queryParams || {}, overrides.queryParams || {});
  const url = buildUrl(baseUrl, apiConfig.endpoint, queryParams);
  const method = (apiConfig.method || 'GET').toUpperCase();

  const headers = Object.assign({}, apiConfig.headers || {}, overrides.headers || {});

  if (apiConfig.authRequired) {
    const cookieVal = apiConfig.cookieHeader || overrides.cookieHeader || __ENV.API_COOKIE;
    const explicitBearer = apiConfig.bearerToken || overrides.bearerToken || __ENV.API_BEARER_TOKEN;

    if (cookieVal) {
      const cleanCookie = String(cookieVal).replace(/^Cookie:\s*/i, '').trim();
      if (!cleanCookie.includes('=') && cleanCookie.split('.').length === 3 && !explicitBearer) {
        // User pasted a raw JWT into the Cookie field
        headers['Authorization'] = `Bearer ${cleanCookie}`;
      } else {
        headers['Cookie'] = cleanCookie;
      }
    }
    if (explicitBearer) {
      const tokenType = (envConfig.auth && envConfig.auth.tokenType) || 'Bearer';
      const cleanBearer = String(explicitBearer).replace(/^Bearer\s+/i, '').trim();
      headers['Authorization'] = `${tokenType} ${cleanBearer}`;
    } else if (!cookieVal && apiConfig.authMode !== 'cookie-manual') {
      const reuse = apiConfig.reuseSessionToken !== false &&
        (envConfig.auth ? envConfig.auth.reuseTokenForReadOnly !== false : true);
      const token = getOrRefreshToken(envConfig, userCredentials, reuse, baseUrl, apiConfig.dynamicAuth || null);
      if (token) {
        const tokenType = (envConfig.auth && envConfig.auth.tokenType) || 'Bearer';
        headers['Authorization'] = `${tokenType} ${token}`;
      }
    }
  }

  let body = null;
  if (method !== 'GET' && method !== 'DELETE') {
    let payloadObj = overrides.payload !== undefined ? overrides.payload : apiConfig.payload;
    if (apiConfig.useUserFromCsv && userCredentials && __ENV.K6_ONCE !== 'true') {
      const credPatch = { password: userCredentials.password };
      if (payloadObj && Object.prototype.hasOwnProperty.call(payloadObj, 'mobile')) {
        credPatch.mobile = userCredentials.mobile || __ENV.TEST_MOBILE;
        delete credPatch.password;
      } else if (payloadObj && Object.prototype.hasOwnProperty.call(payloadObj, 'email')) {
        credPatch.email = userCredentials.email || userCredentials.username;
      } else {
        credPatch.username = userCredentials.username || userCredentials.email;
      }
      payloadObj = Object.assign({}, payloadObj || {}, credPatch);
    }
    if (payloadObj !== null && payloadObj !== undefined) {
      body = typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj);
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
    }
  }

  const tags = Object.assign(
    {
      api: apiConfig.id || apiConfig.name,
      environment: envConfig.name,
      method: method,
    },
    apiConfig.tags || {},
    overrides.tags || {}
  );

  const params = {
    headers,
    tags,
    timeout: overrides.timeout || '15s',
  };
  // A Cookie header we set ourselves is the only cookie source. Without this, k6 also sends the cookies it stored
  // from the login response and the server receives every cookie twice.
  if (headers['Cookie']) params.jar = new http.CookieJar();

  const rlCoordUrl = __ENV.K6_RL_COORDINATOR || '';
  const rlStrategy = __ENV.K6_RL_STRATEGY || (__ENV.K6_RL_PROTECTION === 'true' ? 'respect' : 'observe');
  const rlProtection = rlStrategy === 'respect';
  const rlObserve = rlStrategy === 'respect' || rlStrategy === 'observe';
  const rlMaxRetries = Math.min(5, Math.max(0, parseInt(__ENV.K6_RL_MAX_RETRIES || '2', 10)));
  const rlScopeKey =
    (userCredentials && (userCredentials.mobile || userCredentials.email || userCredentials.username)) || 'default';

  function extractRateLimitHeaders(respHeaders) {
    const out = {};
    if (!respHeaders) return out;
    const keys = [
      'ratelimit-limit',
      'ratelimit-remaining',
      'ratelimit-reset',
      'ratelimit-policy',
      'ratelimit-scope',
      'x-ratelimit-limit',
      'x-ratelimit-remaining',
      'x-ratelimit-reset',
      'x-ratelimit-window',
      'x-ratelimit-scope',
      'retry-after',
    ];
    for (const [k, v] of Object.entries(respHeaders)) {
      if (keys.includes(String(k).toLowerCase())) {
        out[String(k).toLowerCase()] = Array.isArray(v) ? String(v[0]) : String(v);
      }
    }
    return out;
  }

  let totalQueueWaitMs = 0;
  let rlStatusLabel = rlStrategy === 'stress' ? 'STRESS_TEST' : 'UNKNOWN';
  if (rlCoordUrl && rlProtection) {
    try {
      const acq = http.post(
        `${rlCoordUrl}/acquire`,
        JSON.stringify({ url, method, scopeKey: String(rlScopeKey), protectionEnabled: true }),
        { headers: { 'Content-Type': 'application/json' }, timeout: '2s', tags: { internal: 'ratelimit' } }
      );
      if (acq.status === 200) {
        const decision = acq.json();
        if (decision && decision.detectionStatus) {
          rlStatusLabel = decision.detectionStatus;
        }
        if (decision && decision.action === 'WAIT' && decision.waitMs > 0) {
          rateLimitQueuedCounter.add(1);
          rateLimitQueueWaitTrend.add(decision.waitMs);
          totalQueueWaitMs += decision.waitMs;
          sleep(decision.waitMs / 1000);
        }
      }
    } catch (_) {}
  }

  let res = http.request(method, url, body, params);
  let attempt = 0;

  // Automatic per-user token refresh / re-login on 401 when using dynamic multi-user auth
  const usingPerUserAuth = apiConfig.authRequired && !apiConfig.bearerToken && apiConfig.authMode !== 'cookie-manual';
  if (res.status === 401 && usingPerUserAuth && userCredentials) {
    authUnauthorized401Counter.add(1);
    const recovered = handleUnauthorizedAndRefresh(envConfig, userCredentials, apiConfig.dynamicAuth || null, baseUrl);
    if (recovered && recovered.token) {
      const tokenType = (envConfig.auth && envConfig.auth.tokenType) || 'Bearer';
      params.headers['Authorization'] = `${tokenType} ${recovered.token}`;
      res = http.request(method, url, body, params);
    }
  }
  if (res.status === 403) {
    authForbidden403Counter.add(1);
  }

  while (res.status === 429 && rlProtection && attempt < rlMaxRetries) {
    attempt += 1;
    rlStatusLabel = 'COOLDOWN_RETRY';
    rateLimitRetriesCounter.add(1);
    const rlHeaders = extractRateLimitHeaders(res.headers);
    let waitSec = null;
    if (rlHeaders['retry-after']) {
      const n = Number(rlHeaders['retry-after']);
      if (Number.isFinite(n) && n >= 0) waitSec = Math.min(15, n);
    }
    if (waitSec === null) {
      // Exponential backoff + jitter only when no reliable Retry-After is supplied
      waitSec = Math.min(15, Math.pow(2, attempt - 1) + Math.random() * 0.5);
    }
    if (rlCoordUrl) {
      try {
        http.post(
          `${rlCoordUrl}/feedback`,
          JSON.stringify({ url, method, status: res.status, headers: rlHeaders, retried: true, queueWaitMs: waitSec * 1000, scopeKey: String(rlScopeKey) }),
          { headers: { 'Content-Type': 'application/json' }, timeout: '2s', tags: { internal: 'ratelimit' } }
        );
      } catch (_) {}
    }
    rateLimitQueueWaitTrend.add(waitSec * 1000);
    totalQueueWaitMs += waitSec * 1000;
    sleep(waitSec);
    res = http.request(method, url, body, params);
  }

  if (rlCoordUrl && rlObserve && __VU <= 30) {
    try {
      const rlHeaders = extractRateLimitHeaders(res.headers);
      if (Object.keys(rlHeaders).length > 0 || res.status === 429) {
        const fb = http.post(
          `${rlCoordUrl}/feedback`,
          JSON.stringify({ url, method, status: res.status, headers: rlHeaders, retried: attempt > 0, queueWaitMs: 0, scopeKey: String(rlScopeKey) }),
          { headers: { 'Content-Type': 'application/json' }, timeout: '2s', tags: { internal: 'ratelimit' } }
        );
        if (fb.status === 200) {
          const fbJson = fb.json();
          if (fbJson && fbJson.endpoint && fbJson.endpoint.detectionStatus) {
            rlStatusLabel = fbJson.endpoint.detectionStatus;
          }
        }
      }
    } catch (_) {}
  }
  apiDurationTrend.add(res.timings.duration, { api: apiConfig.id || apiConfig.name });
  if (res.timings && typeof res.timings.looking_up === 'number') {
    apiDnsLookupTrend.add(res.timings.looking_up);
  }
  if (res.timings && res.timings.connecting > 0) {
    newConnectionsCounter.add(1);
  }

  const expectedStatuses = Array.isArray(apiConfig.expectedStatus)
    ? apiConfig.expectedStatus
    : [apiConfig.expectedStatus || 200];

  const isSuccess = recordStatusAndErrors(res, expectedStatuses);
  validateApiResponse(res, apiConfig, check);

  const sampleKey = `${method}:${apiConfig.endpoint}:${res.status}`;
  if (sampledResponsesCount < 8 && !seenSampleKeys.has(sampleKey) && __VU <= 5) {
    seenSampleKeys.add(sampleKey);
    sampledResponsesCount += 1;
    const rawBody = res.error ? res.error : (typeof res.body === 'string' ? res.body : '');
    let reqSummary = '-';
    if (body && typeof body === 'string') {
      try {
        const parsedReq = JSON.parse(body);
        for (const k of Object.keys(parsedReq)) {
          if (/password|token|secret|otp/i.test(k)) parsedReq[k] = '[REDACTED]';
        }
        reqSummary = JSON.stringify(parsedReq).slice(0, 240);
      } catch (_) {
        reqSummary = sanitizeMessage(body);
      }
    }
    console.error(`[K6_RESP_SAMPLE] ${JSON.stringify({
      method,
      url,
      reqPayload: reqSummary,
      status: res.status,
      durationMs: Math.round(res.timings.duration),
      result: isSuccess ? 'PASS' : 'FAIL',
      body: sanitizeMessage(rawBody),
    })}`);
  }

  if (TRACE_ENABLED && traceCount < TRACE_LIMIT) {
    traceCount += 1;
    let payloadData = null;
    if (body && typeof body === 'string') {
      try { payloadData = JSON.parse(body); } catch (_) {}
    }
    const accountId =
      (payloadData && (payloadData.phone || payloadData.mobile || payloadData.email || payloadData.username)) ||
      (userCredentials && (userCredentials.mobile || userCredentials.email || userCredentials.username)) ||
      '-';

    let respSummary = res.error ? sanitizeMessage(res.error) : '';
    if (!respSummary && typeof res.body === 'string') {
      try {
        const parsed = JSON.parse(res.body);
        const errObj = parsed.error && typeof parsed.error === 'object' ? parsed.error : null;
        const msg =
          parsed.message ||
          (errObj && (errObj.message || errObj.code)) ||
          (typeof parsed.error === 'string' ? parsed.error : null) ||
          (parsed.success !== undefined ? `success=${parsed.success}` : 'OK');
        respSummary = sanitizeMessage(msg);
      } catch (_) {
        respSummary = sanitizeMessage(res.body);
      }
    }

    console.error(`[K6_TRACE] ${JSON.stringify({
      ts: Date.now(),
      vu: __VU,
      iter: __ITER,
      channel: envConfig.name === 'logistic' ? 'MOBILE' : 'WEBSITE',
      account: String(accountId),
      method,
      url,
      status: res.status,
      durationMs: Math.round(res.timings.duration),
      queueWaitMs: Math.round(totalQueueWaitMs),
      retries: attempt,
      rateLimitStatus: rlStatusLabel,
      authStatus: apiConfig.authRequired ? (res.status === 403 ? 'FORBIDDEN' : (res.status === 401 ? 'AUTH_FAILED' : getUserSessionStatus(userCredentials))) : 'PUBLIC',
      result: isSuccess ? 'PASS' : 'FAIL',
      response: respSummary || (isSuccess ? 'OK' : `HTTP ${res.status}`),
    })}`);
  }

  return res;
}
