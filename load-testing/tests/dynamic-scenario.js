/**
 * Universal Dynamic Scenario Runner for K6
 * Executes any single-API or multi-step chained scenario defined at runtime
 * via K6_DYNAMIC_SPEC JSON — zero custom .js scenario files required.
 *
 * Supports template variables:
 *   {{vu}}, {{iter}}, {{timestamp}}, {{random}},
 *   {{csv.email}}, {{csv.mobile}}, {{csv.username}}, {{csv.password}},
 *   plus any variable extracted from previous steps (e.g. {{userId}}, {{authToken}}).
 */
import http from 'k6/http';
import { group, sleep } from 'k6';
import {
  loadEnvironmentConfig,
  loadTestConfig,
  buildK6Options,
} from '../utils/config-loader.js';
import { getUserForVU } from '../utils/data-loader.js';
import { executeApiRequest } from '../utils/request-builder.js';
import { getNestedField } from '../utils/validators.js';

if (!__ENV.K6_DYNAMIC_SPEC) {
  throw new Error('K6_DYNAMIC_SPEC environment variable is required for dynamic-scenario.js');
}

const spec = JSON.parse(open(__ENV.K6_DYNAMIC_SPEC).replace(/^\uFEFF/, ''));
const envConfig = loadEnvironmentConfig(spec.env || __ENV.K6_ENV || 'local');
const testConfig = loadTestConfig();

const primaryStep = (spec.steps && spec.steps[0]) || {};
const primaryApiCfg = {
  id: spec.id || 'dynamic-scenario',
  name: spec.name || primaryStep.name || 'Dynamic Scenario',
  thresholds: spec.thresholds || { p95: 1000, p99: 2000, errorRate: 1 },
  execution: spec.execution || { vus: 5, duration: '10s' },
};

export const options = buildK6Options(spec.testType || 'smoke', envConfig, primaryApiCfg);

function interpolate(value, vars) {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, key) => {
      return vars[key] !== undefined && vars[key] !== null ? String(vars[key]) : '';
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolate(item, vars));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value)) {
      out[k] = interpolate(value[k], vars);
    }
    return out;
  }
  return value;
}

function splitUrl(rawUrl) {
  const isFull = /^https?:\/\//i.test(rawUrl);
  if (!isFull) return { baseUrl: null, endpoint: rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}` };
  const match = rawUrl.match(/^(https?:\/\/[^/]+)(\/.*)?$/i);
  return {
    baseUrl: match ? match[1] : rawUrl,
    endpoint: match && match[2] ? match[2] : '/',
  };
}

// "Login once" mode (spec.loginOnce). Each VU runs its login-phase steps (the steps that do not need auth)
// in its first iteration only and keeps the session (token or cookies) here. Later iterations run only the
// steps that need auth, so a timed test sends one real OTP per user instead of one per iteration.
// Module-level state is per VU in k6.
let vuState = null;
const REFRESH_EVERY_MS = spec.refreshEveryMs || 10 * 60 * 1000; // access tokens last 15 minutes

export default function () {
  const loginOnce = spec.loginOnce === true;
  const resumed = loginOnce && vuState !== null;

  // The login failed for this user earlier: do not retry, every retry would send another real OTP.
  if (resumed && vuState.failed) {
    sleep(1);
    return;
  }

  let user;
  if (resumed) {
    user = vuState.user; // keep the same user for the whole run
  } else {
    const totalVUs = parseInt(__ENV.K6_TOTAL_VUS || __ENV.K6_OPT_VUS || __ENV.K6_PER_VU_VUS || '1', 10);
    const noDuplicate = __ENV.K6_NO_DUPLICATE === 'true';
    user = getUserForVU(__VU, __ITER, totalVUs, noDuplicate);
    if (!user) {
      sleep(0.5);
      return;
    }
  }
  const vars = resumed ? vuState.vars : {
    vu: __VU,
    iter: __ITER,
    timestamp: Date.now(),
    random: Math.floor(Math.random() * 1000000),
    'csv.email': user.email || '',
    'csv.mobile': user.mobile || '',
    'csv.otp': user.otp || '',
    'csv.username': user.username || '',
    'csv.password': user.password || '',
  };
  if (resumed) {
    vars.iter = __ITER;
    vars.timestamp = Date.now();
    vars.random = Math.floor(Math.random() * 1000000);
  }
  let loginFailed = false;

  // Cookie / session handling: cookies set by a step are collected into {{cookieHeader}} for later steps.
  // A fresh login starts with an empty cookie jar, so one user's session never carries over to the next.
  const sessionCookies = resumed ? vuState.sessionCookies : {};
  if (!resumed) {
    try {
      const jar = http.cookieJar();
      (spec.steps || []).forEach((s) => {
        const m = interpolate(s.url || '', vars).match(/^(https?:\/\/[^/]+)/i);
        if (m) jar.clear(m[1]);
      });
    } catch (_) {}
  }

  group(spec.name || 'Dynamic Scenario', function () {
    for (let i = 0; i < (spec.steps || []).length; i++) {
      const step = spec.steps[i];
      // Login-once mode, later iterations: skip the login-phase steps. A refresh step is the exception and
      // runs again once the token is old.
      if (resumed && !step.authRequired) {
        const refreshDue = step.isRefresh && Date.now() - vuState.authAt > REFRESH_EVERY_MS;
        if (!refreshDue) continue;
      }
      // Some roles are not allowed to call this step (e.g. no dashboard:read); skip it for them.
      if (Array.isArray(step.skipForRoles) && user.role && step.skipForRoles.indexOf(user.role) !== -1) {
        continue;
      }
      // This step needs a token from an earlier step (e.g. {{authToken}}) but none was extracted, such as
      // a verify call that returned no token. Stop this user's flow instead of letting the request builder
      // fall back to its own login.
      if (step.bearerToken && !interpolate(step.bearerToken, vars)) {
        loginFailed = true;
        break;
      }
      // Same rule for the cookie / session mode: no cookie was set by an earlier step.
      if (step.cookieHeader && !interpolate(step.cookieHeader, vars)) {
        loginFailed = true;
        break;
      }
      const resolvedUrl = interpolate(step.url || '/', vars);
      const { baseUrl, endpoint } = splitUrl(resolvedUrl);

      const stepCfg = {
        id: step.id || `step-${i + 1}`,
        name: step.name || `Step ${i + 1}: ${(step.method || 'GET').toUpperCase()} ${endpoint}`,
        method: (step.method || 'GET').toUpperCase(),
        baseUrl,
        endpoint,
        headers: interpolate(step.headers || { 'Content-Type': 'application/json', Accept: 'application/json' }, vars),
        queryParams: interpolate(step.queryParams || {}, vars),
        payload: step.payload !== undefined ? interpolate(step.payload, vars) : null,
        authRequired: Boolean(step.authRequired),
        // A step that sends a cookie must not fall back to the per-user login on a 401.
        authMode: step.authMode || (step.cookieHeader ? 'cookie-manual' : null),
        dynamicAuth: step.dynamicAuth ? interpolate(step.dynamicAuth, vars) : null,
        reuseSessionToken: step.reuseSessionToken !== false,
        bearerToken: step.bearerToken ? interpolate(step.bearerToken, vars) : null,
        cookieHeader: step.cookieHeader ? interpolate(step.cookieHeader, vars) : null,
        expectedStatus: step.expectedStatus || [200, 201],
        validation: {
          jsonOnly: step.jsonOnly !== false,
          requiredFields: Array.isArray(step.requiredFields) ? step.requiredFields : [],
        },
        tags: {
          api: step.id || `step-${i + 1}`,
          scenario: spec.name || 'dynamic',
        },
      };

      const res = executeApiRequest(stepCfg, envConfig, user);

      // Stop this user's remaining steps if this one failed (e.g. Send OTP -> Verify -> protected).
      if (stepCfg.expectedStatus.indexOf(res.status) === -1) {
        // Independent APIs ("Multiple APIs" tab): one failing API must not stop the others.
        if (spec.independentSteps === true) continue;
        // A failed login-phase step means this user never got a session.
        if (!step.authRequired && !step.isRefresh) loginFailed = true;
        break;
      }
      if (step.isRefresh && vuState) vuState.authAt = Date.now();

      // Collect Set-Cookie values from this response (latest value per cookie name).
      if (res.cookies) {
        for (const name of Object.keys(res.cookies)) {
          const list = res.cookies[name];
          if (list && list.length) sessionCookies[name] = list[list.length - 1].value;
        }
        const pairs = Object.keys(sessionCookies).map((k) => `${k}=${sessionCookies[k]}`);
        if (pairs.length) vars.cookieHeader = pairs.join('; ');
      }

      if (step.extractVars && typeof step.extractVars === 'object') {
        try {
          const jsonBody = res.json();
          for (const [varName, jsonPath] of Object.entries(step.extractVars)) {
            const extracted = getNestedField(jsonBody, jsonPath);
            if (extracted !== undefined) {
              vars[varName] = extracted;
            }
          }
        } catch (_) {}
      }

      if (step.thinkTimeMs && step.thinkTimeMs > 0) {
        sleep(step.thinkTimeMs / 1000);
      }
    }
  });

  // First iteration in login-once mode: remember the user and the session for the later iterations.
  if (loginOnce && !resumed) {
    vuState = { user, vars, sessionCookies, failed: loginFailed, authAt: Date.now() };
  }

  const defaultThink = testConfig.defaults.thinkTimeMinMs || 300;
  sleep(defaultThink / 1000);
}
