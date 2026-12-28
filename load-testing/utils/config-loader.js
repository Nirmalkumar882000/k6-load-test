/**
 * K6 Configuration Loader
 * Loads environment, test profile, threshold, and API configurations
 * using K6's init-context open() and applies __ENV overrides.
 */

const TEST_CONFIG_RAW = open('../config/test-config.json');
const THRESHOLDS_RAW = open('../config/thresholds.json');
const REGISTRY_RAW = open('../config/apis/registry.json');

const ENV_FILES = {
  local: open('../config/environments/local.json'),
  uat: open('../config/environments/uat.json'),
  staging: open('../config/environments/staging.json'),
  custom: open('../config/environments/custom.json'),
  logistic: open('../config/environments/logistic.json'),
};

const API_FILES = {
  login: open('../config/apis/website/login.json'),
  'send-otp': open('../config/apis/mobile/send-otp.json'),
  'verify-otp': open('../config/apis/mobile/verify-otp.json'),
};

export function resolvePlaceholders(value, envVars) {
  if (typeof value === 'string') {
    return value.replace(/\$\{([A-Z0-9_]+)\}/g, (_, key) => {
      return envVars[key] !== undefined ? envVars[key] : '';
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolvePlaceholders(item, envVars));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value)) {
      out[k] = resolvePlaceholders(value[k], envVars);
    }
    return out;
  }
  return value;
}

export function loadTestConfig() {
  return JSON.parse(TEST_CONFIG_RAW);
}

export function loadThresholds() {
  return JSON.parse(THRESHOLDS_RAW);
}

export function loadEnvironmentConfig(envName) {
  const targetEnv = (envName || __ENV.K6_ENV || 'local').toLowerCase();
  const raw = ENV_FILES[targetEnv];
  if (!raw) {
    throw new Error(`Unknown environment "${targetEnv}". Supported: ${Object.keys(ENV_FILES).join(', ')}`);
  }
  const config = JSON.parse(raw);

  if (__ENV.BASE_URL) {
    config.baseUrl = __ENV.BASE_URL;
  } else if (targetEnv === 'custom' && __ENV.CUSTOM_BASE_URL) {
    config.baseUrl = __ENV.CUSTOM_BASE_URL;
  }

  config.baseUrl = config.baseUrl.replace(/\/+$/, '');
  return config;
}

export function loadApiConfig(apiId) {
  if (__ENV.K6_CUSTOM_URL) {
    const rawUrl = __ENV.K6_CUSTOM_URL.trim();
    const isFullUrl = /^https?:\/\//i.test(rawUrl);
    let baseUrl = null;
    let endpoint = rawUrl;
    if (isFullUrl) {
      const match = rawUrl.match(/^(https?:\/\/[^/]+)(\/.*)?$/i);
      baseUrl = match ? match[1] : rawUrl;
      endpoint = match && match[2] ? match[2] : '/';
    }
    const method = (__ENV.K6_CUSTOM_METHOD || 'GET').toUpperCase();
    const authRequired = __ENV.K6_AUTH_REQUIRED === 'true';
    return {
      id: 'custom-api',
      name: `Custom API (${method} ${endpoint})`,
      method,
      baseUrl,
      endpoint,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      queryParams: {},
      payload: method === 'POST' || method === 'PUT' || method === 'PATCH'
        ? { email: __ENV.TEST_EMAIL || __ENV.TEST_USERNAME || '', password: __ENV.TEST_PASSWORD || '' }
        : null,
      authRequired,
      reuseSessionToken: true,
      expectedStatus: [200, 201],
      validation: { jsonOnly: true },
      thresholds: { p95: 1000, p99: 2000, errorRate: 1 },
      execution: { vus: 5, duration: '30s', rampUp: '5s', rampDown: '5s' },
      tags: { api: 'custom-api', module: 'custom' },
    };
  }

  const id = (apiId || __ENV.K6_API || '').toLowerCase();
  if (!id || !API_FILES[id]) {
    throw new Error(`Unknown API "${id}". Available APIs: ${Object.keys(API_FILES).join(', ')}`);
  }
  const rawObj = JSON.parse(API_FILES[id]);
  return resolvePlaceholders(rawObj, __ENV);
}

export function loadAllApiConfigs() {
  const registry = JSON.parse(REGISTRY_RAW);
  const apis = {};
  for (const id of registry.apis) {
    if (API_FILES[id]) {
      apis[id] = resolvePlaceholders(JSON.parse(API_FILES[id]), __ENV);
    }
  }
  return apis;
}

function parseDurationSec(raw) {
  if (!raw) return 0;
  const s = String(raw).trim().toLowerCase();
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/);
  if (!m) return 0;
  const val = parseFloat(m[1]);
  const unit = m[2] || 's';
  if (unit === 'ms') return Math.max(1, Math.round(val / 1000));
  if (unit === 'm') return Math.round(val * 60);
  if (unit === 'h') return Math.round(val * 3600);
  return Math.round(val);
}

function normalizeDurationStr(raw, fallback = '30s') {
  if (!raw) return fallback;
  const s = String(raw).trim().toLowerCase();
  if (/^\d+$/.test(s)) return `${s}s`;
  if (/^\d+(?:\.\d+)?(ms|s|m|h)$/.test(s)) return s;
  return fallback;
}

export function buildK6Options(testType, envConfig, apiConfig) {
  const normalizedType = testType === 'soak'
    ? 'endurance'
    : (testType === 'burst' || testType === 'same-time' ? 'simultaneous' : testType);
  const testConfig = loadTestConfig();
  const globalThresholds = loadThresholds();
  const scenario = testConfig.scenarios[normalizedType];

  const p95 = (apiConfig && apiConfig.thresholds && apiConfig.thresholds.p95) ||
    (envConfig.thresholds && envConfig.thresholds.api && envConfig.thresholds.api.p95Ms) ||
    globalThresholds.api.p95Ms;

  const p99 = (apiConfig && apiConfig.thresholds && apiConfig.thresholds.p99) ||
    (envConfig.thresholds && envConfig.thresholds.api && envConfig.thresholds.api.p99Ms) ||
    globalThresholds.api.p99Ms;

  const errPct = (apiConfig && apiConfig.thresholds && apiConfig.thresholds.errorRate) ||
    (envConfig.thresholds && envConfig.thresholds.api && envConfig.thresholds.api.errorRatePercent) ||
    globalThresholds.api.errorRatePercent;

  const options = {
    discardResponseBodies: testConfig.defaults.discardResponseBodies,
    thresholds: {
      http_req_duration: [`p(95)<${p95}`, `p(99)<${p99}`],
      http_req_failed: [`rate<${(errPct / 100).toFixed(4)}`],
      checks: [`rate>${(globalThresholds.api.checkPassRatePercent / 100).toFixed(4)}`],
    },
    tags: {
      environment: envConfig.name,
      testType: normalizedType,
    },
  };

  if (__ENV.K6_EXECUTOR === 'per-vu-iterations') {
    const vus = __ENV.K6_PER_VU_VUS ? parseInt(__ENV.K6_PER_VU_VUS, 10) : 1;
    const iterations = __ENV.K6_PER_VU_ITERS ? parseInt(__ENV.K6_PER_VU_ITERS, 10) : 1;
    options.scenarios = {
      default: {
        executor: 'per-vu-iterations',
        vus,
        iterations,
        maxDuration: normalizeDurationStr(__ENV.K6_OPT_DURATION, '5m'),
      },
    };
    return options;
  }

  if (normalizedType === 'simultaneous') {
    const vus = __ENV.K6_OPT_VUS ? parseInt(__ENV.K6_OPT_VUS, 10) : 100;
    options.scenarios = {
      default: {
        executor: 'per-vu-iterations',
        vus,
        iterations: 1,
        maxDuration: normalizeDurationStr(__ENV.K6_OPT_DURATION, '5m'),
      },
    };
    return options;
  }

  if (normalizedType === 'ramp') {
    options.stages = [
      { target: 5, duration: '20s' },
      { target: 50, duration: '30s' },
      { target: 100, duration: '30s' },
      { target: 250, duration: '1m' },
      { target: 500, duration: '1m' },
      { target: 750, duration: '1m' },
      { target: 1000, duration: '2m' },
      { target: 0, duration: '30s' },
    ];
    return options;
  }

  if (normalizedType === 'api' && apiConfig && apiConfig.execution) {
    const exec = apiConfig.execution;
    const vus = __ENV.K6_OPT_VUS ? parseInt(__ENV.K6_OPT_VUS, 10) : exec.vus;
    const duration = __ENV.K6_OPT_DURATION || exec.duration;
    if (exec.rampUp && exec.rampDown) {
      options.stages = [
        { duration: exec.rampUp, target: vus },
        { duration: duration, target: vus },
        { duration: exec.rampDown, target: 0 },
      ];
    } else {
      options.vus = vus;
      options.duration = duration;
    }
    return options;
  }

  if (!scenario) {
    throw new Error(`Unknown test scenario "${testType}".`);
  }

  if (scenario.stages) {
    const maxStageTarget = Math.max(...scenario.stages.map((s) => s.target || 0), 1);
    const customVUs = __ENV.K6_OPT_VUS ? parseInt(__ENV.K6_OPT_VUS, 10) : null;
    const totalStageSec = scenario.stages.reduce((sum, s) => sum + parseDurationSec(s.duration), 0) || 1;
    const customDurSec = __ENV.K6_OPT_DURATION ? parseDurationSec(__ENV.K6_OPT_DURATION) : 0;
    const vuRatio = (customVUs && customVUs > 0 && customVUs !== maxStageTarget) ? (customVUs / maxStageTarget) : 1;
    const durRatio = (customDurSec > 0 && Math.abs(customDurSec - totalStageSec) > 5) ? (customDurSec / totalStageSec) : 1;

    options.stages = scenario.stages.map((s) => ({
      target: s.target === 0 ? 0 : (vuRatio !== 1 ? Math.max(1, Math.round(s.target * vuRatio)) : s.target),
      duration: durRatio !== 1 ? `${Math.max(1, Math.round(parseDurationSec(s.duration) * durRatio))}s` : s.duration,
    }));
  } else {
    options.vus = __ENV.K6_OPT_VUS ? parseInt(__ENV.K6_OPT_VUS, 10) : scenario.vus;
    options.duration = normalizeDurationStr(__ENV.K6_OPT_DURATION, scenario.duration);
  }

  return options;
}
