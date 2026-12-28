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

export default function () {
<<<<<<< Updated upstream
  const totalVUs = parseInt(__ENV.K6_TOTAL_VUS || __ENV.K6_OPT_VUS || __ENV.K6_PER_VU_VUS || '1', 10);
  const noDuplicate = __ENV.K6_NO_DUPLICATE === 'true';
  const user = getUserForVU(__VU, __ITER, totalVUs, noDuplicate);
  if (!user) {
    sleep(0.5);
=======
  const totalVUs = parseInt(__ENV.K6_TOTAL_VUS || __ENV.K6_VUS || __ENV.K6_PER_VU_VUS || '1', 10);
  const noDuplicate = __ENV.K6_NO_DUPLICATE === 'true';
  const user = getUserForVU(__VU, __ITER, totalVUs, noDuplicate);
  if (!user) {
>>>>>>> Stashed changes
    return;
  }
  const vars = {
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

  group(spec.name || 'Dynamic Scenario', function () {
    for (let i = 0; i < (spec.steps || []).length; i++) {
      const step = spec.steps[i];
      // Some roles are not allowed to call this step (e.g. no dashboard:read); skip it for them.
      if (Array.isArray(step.skipForRoles) && user.role && step.skipForRoles.indexOf(user.role) !== -1) {
        continue;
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
        authMode: step.authMode || null,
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
        break;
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

  const defaultThink = testConfig.defaults.thinkTimeMinMs || 300;
  sleep(defaultThink / 1000);
}
