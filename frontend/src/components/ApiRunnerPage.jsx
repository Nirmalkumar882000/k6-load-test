import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import fleetmateEndpoints from '../data/fleetmate-endpoints.json';
import { bodiesFor, isFleetMate } from '../data/login-bodies';
import fleetmateExamples from '../data/fleetmate-examples.json';
import { ENVIRONMENTS } from './ProjectsPage.jsx';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Play,
  Square,
  Terminal,
  ShieldAlert,
  Plus,
  Trash2,
  Layers,
  Copy,
  Eraser,
  Sparkles,
  Check,
  Table,
  SlidersHorizontal,
  Zap,
  ListChecks,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useDialog } from './DialogProvider.jsx';
import { InfoTip } from './InfoTip.jsx';
import { MultiApiPanel, newApi, jsonError, urlProblem } from './MultiApiPanel.jsx';

// Small heading used to group the request builder into clear sections.
function SectionLabel({ order = '', icon: Icon, title, hint }) {
  return (
    <div className={`${order} flex items-center gap-2`}>
      {Icon && <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />}
      <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">{title}</span>
      {hint && <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400">— {hint}</span>}
    </div>
  );
}

// FleetMate endpoint catalogue (generated from fleetmate-api-dev.csv)
const FLEETMATE_ENDPOINTS = fleetmateEndpoints;

// Multi-step login templates. Each login type fills in its steps; the user can still edit them.
// Builds a step URL from a project profile; empty when no project is chosen.
function stepUrl(profile, key) {
  const base = profile && profile.environments && profile.environments.dev && profile.environments.dev.baseUrl;
  return base && profile.paths && profile.paths[key] ? base + profile.paths[key] : '';
}

function createOtpLoginSteps(profile = null) {
  const bodies = bodiesFor(profile);
  const allSteps = [
    {
      name: 'Step 1: Send OTP',
      method: 'POST',
      url: stepUrl(profile, 'otpRequest'),
      headersText: '{\n  "Content-Type": "application/json"\n}',
      payloadText: bodies.otpRequest.payload,
      extractVarsText: bodies.otpRequest.extract,
      bearerToken: '',
      expectedStatus: '200,201',
      authRequired: false,
    },
    {
      name: 'Step 2: Verify OTP',
      method: 'POST',
      url: stepUrl(profile, 'otpVerify'),
      headersText: '{\n  "Content-Type": "application/json"\n}',
      payloadText: bodies.otpVerify.payload,
      extractVarsText: bodies.otpVerify.extract,
      bearerToken: '',
      expectedStatus: '200,201',
      authRequired: false,
    },
    {
      name: 'Step 3: Protected Request',
      // A project can give this call a body (for example a "check token" POST); without one it is a GET.
      method: bodies.protected.payload.trim() ? 'POST' : 'GET',
      url: stepUrl(profile, 'protected'),
      headersText: bodies.protected.payload.trim() ? '{\n  "Content-Type": "application/json"\n}' : '{\n  "Accept": "application/json"\n}',
      payloadText: bodies.protected.payload,
      extractVarsText: '{}',
      // Token handling "Bearer": the token extracted in Step 2 is sent as the Authorization header.
      bearerToken: '{{authToken}}',
      expectedStatus: '200',
      authRequired: true,
    },
    {
      name: 'Step 4: Dashboard API',
      method: 'GET',
      url: stepUrl(profile, 'dashboard'),
      headersText: '{\n  "Accept": "application/json"\n}',
      payloadText: '',
      extractVarsText: '{}',
      bearerToken: '{{authToken}}',
      expectedStatus: '200',
      authRequired: true,
      // Fleet Mate: conductor and parent roles have no dashboard:read, so skip the call for them.
      ...(isFleetMate(profile) ? { skipForRoles: ['conductor', 'parent'] } : {}),
    },
  ];
  // A project without a dashboard path has no Step 4 (the dashboard call is optional).
  const hasDashboard = !profile || Boolean(profile.paths && profile.paths.dashboard);
  return hasDashboard ? allSteps : allSteps.filter((st) => !st.name.startsWith('Step 4'));
}

// Email & password: the login path comes from the profile's paths.emailLogin. If the profile does not
// define it yet, the URL stays blank and the run guard blocks the run, so nothing is called by accident.
function createEmailLoginSteps(profile = null) {
  const bodies = bodiesFor(profile);
  return [
    {
      name: 'Step 1: Login (email & password)',
      method: 'POST',
      url: stepUrl(profile, 'emailLogin'),
      headersText: '{\n  "Content-Type": "application/json"\n}',
      payloadText: bodies.emailLogin.payload,
      extractVarsText: bodies.emailLogin.extract,
      bearerToken: '',
      expectedStatus: '200,201',
      authRequired: false,
    },
    {
      name: 'Step 2: Protected Request',
      method: bodies.protected.payload.trim() ? 'POST' : 'GET',
      url: stepUrl(profile, 'protected'),
      headersText: bodies.protected.payload.trim() ? '{\n  "Content-Type": "application/json"\n}' : '{\n  "Accept": "application/json"\n}',
      payloadText: bodies.protected.payload,
      extractVarsText: '{}',
      bearerToken: '{{authToken}}',
      expectedStatus: '200',
      authRequired: true,
    },
  ];
}

// Token handling decides how a protected step gets its credentials:
//  - bearer:  the token extracted at login goes out as Authorization: Bearer {{authToken}}
//  - cookie / session: cookies set at login are sent back as the Cookie header ({{cookieHeader}}).
// Only steps that need auth are touched; refresh and login steps stay as they are.
function applyTokenHandling(stepList, mode) {
  return stepList.map((st) => {
    if (!st.authRequired || st.isRefresh) return st;
    if (mode === 'bearer') return { ...st, bearerToken: '{{authToken}}', cookieHeader: '' };
    return { ...st, bearerToken: '', cookieHeader: '{{cookieHeader}}' };
  });
}

// Environments a user can select for a run. Change this list to enable UAT or Production later.
const RUNNABLE_ENVS = ['dev', 'uat', 'staging', 'production'];

// Same key format as the generator: METHOD /api/v1/path with path params normalised to ":p".
function fleetmateKey(method, rawUrl) {
  const p = String(rawUrl || '')
    .replace(/^https?:\/\/[^/]+/, '')
    .split('?')[0]
    .replace(/:[A-Za-z_]\w*/g, ':p');
  return `${String(method || '').toUpperCase()} ${p}`;
}

const TEST_TYPES = [
  { id: 'smoke', label: 'Smoke Test (1-5 VUs)' },
  { id: 'load', label: 'Load Test (Gradual)' },
  { id: 'tiered', label: 'Tiered Test (100-1000 VUs)' },
  { id: 'stress', label: 'Stress Test (Max Limit)' },
  { id: 'spike', label: 'Spike Test (Surge & Recovery)' },
  { id: 'endurance', label: 'Soak / Endurance Test' },
  { id: 'simultaneous', label: 'Simultaneous Login Burst' },
];

const SCENARIO_DEFAULTS = {
  smoke: {
    executionMode: 'loop',
    vus: 5,
    duration: '30s',
    desc: 'Verifies basic API functionality with minimal virtual users (1–5 VUs).',
  },
  load: {
    executionMode: 'loop',
    vus: 100,
    duration: '4m',
    desc: 'Evaluates API performance under expected steady user traffic.',
  },
  tiered: {
    executionMode: 'loop',
    vus: 1000,
    duration: '16m',
    desc: 'Gradually increases virtual users (100 → 250 → 500 → 750 → 1,000) to analyze performance at each load level.',
  },
  stress: {
    executionMode: 'loop',
    vus: 1200,
    duration: '10m',
    desc: 'Pushes system stability beyond expected capacity (up to 1,200 VUs) to find bottlenecks.',
  },
  spike: {
    executionMode: 'loop',
    vus: 1000,
    duration: '6m',
    desc: 'Simulates sudden increases and decreases in user traffic (50 → 1,000 → 50 VUs) to verify recovery.',
  },
  endurance: {
    executionMode: 'loop',
    vus: 500,
    duration: '34m',
    desc: 'Soak test: evaluates system stability, memory leaks, and DB connection health under sustained load.',
  },
  simultaneous: {
    executionMode: 'per-vu',
    vus: 100,
    duration: '5m',
    desc: 'Fires all VUs simultaneously at t=0 (1 request/iteration per unique user).',
  },
};

function createEmptyStep(idx) {
  return {
    name: `Step ${idx}`,
    method: 'POST',
    url: '',
    headersText: '{\n  "Content-Type": "application/json"\n}',
    payloadText: '{\n  "name": "User {{vu}}_{{iter}}",\n  "email": "user_{{vu}}_{{iter}}@test.com"\n}',
    extractVarsText: '{}',
    bearerToken: '',
    expectedStatus: '200,201',
    authRequired: false,
  };
}

const STORAGE_KEY = 'k6_runner_form_v1';

function loadSavedForm() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function ApiRunnerPage({ configs, running, logs, traces = [], liveStats = null, livePoints = [], latestRunId = null, requestedScenario = null, onViewReport, onRunTest, onStopTest }) {
  const { t } = useTranslation();
  const [saved] = useState(() => loadSavedForm());
  // Quick = Target + Load only. Advanced = every option (thresholds, rate limits, DB monitoring, saved presets).
  // Hidden options keep their values and are still sent with the run.
  const [uiMode, setUiMode] = useState(() => {
    try { return localStorage.getItem('k6-runner-ui-mode') === 'advanced' ? 'advanced' : 'quick'; } catch { return 'quick'; }
  });
  useEffect(() => {
    try { localStorage.setItem('k6-runner-ui-mode', uiMode); } catch { /* ignore */ }
  }, [uiMode]);
  const showAdvanced = uiMode === 'advanced';
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [reqTab, setReqTab] = useState('auth'); // request builder tab: 'auth' | 'body' | 'checks'
  const rt = reqTab === 'checks' && !showAdvanced ? 'auth' : reqTab;
  // Results area tabs. Jump to live telemetry when a run starts and to the summary when it ends.
  const [resTab, setResTab] = useState('live'); // 'live' | 'summary' | 'console'
  const prevRunning = useRef(running);
  useEffect(() => {
    if (running && !prevRunning.current) setResTab('live');
    if (!running && prevRunning.current) setResTab('summary');
    prevRunning.current = running;
  }, [running]);
  const [collapsedSteps, setCollapsedSteps] = useState({}); // step index -> true while folded in the flow builder
  const [channel, setChannel] = useState(saved.channel || 'website');
  const [runnerMode, setRunnerMode] = useState(saved.runnerMode || 'dynamic-single'); // 'dynamic-single' | 'dynamic-flow' | 'multi-api'
  const [multiApis, setMultiApis] = useState(() => [newApi({ open: true })]);
  const [multiGapMs, setMultiGapMs] = useState('0');
  const [scenarioName, setScenarioName] = useState(saved.scenarioName || 'Dynamic Multi-Step Flow');
  const [method, setMethod] = useState(saved.method || 'POST');
  const [url, setUrl] = useState(saved.url || '');
  const [authMode, setAuthMode] = useState(saved.authMode || 'none');
  const [bearerToken, setBearerToken] = useState('');
  const [cookieHeader, setCookieHeader] = useState('');
  const [multiAuthLoginUrl, setMultiAuthLoginUrl] = useState(saved.multiAuthLoginUrl || '');
  const [multiAuthRefreshUrl, setMultiAuthRefreshUrl] = useState(saved.multiAuthRefreshUrl || '');
  const [multiAuthTokenPath, setMultiAuthTokenPath] = useState(saved.multiAuthTokenPath || 'accessToken,data.accessToken');
  const [multiAuthRefreshPath, setMultiAuthRefreshPath] = useState(saved.multiAuthRefreshPath || 'refreshToken,data.refreshToken');
  const [expectedStatusStr, setExpectedStatusStr] = useState(saved.expectedStatusStr || '200,201');
  const [headersJson, setHeadersJson] = useState(saved.headersJson || '{\n  "Content-Type": "application/json"\n}');
  const [payloadJson, setPayloadJson] = useState(saved.payloadJson || '{\n  "email": "{{csv.email}}",\n  "password": "{{csv.password}}"\n}');

  // How the login token reaches the API: 'bearer' (Authorization header, token read from the login
  // response body), 'cookie' (Set-Cookie from login sent back as Cookie) or 'session' (session cookie).
  const [tokenHandling, setTokenHandling] = useState('');
  // Login once per user, then repeat only the steps that need auth. Off by default.
  const [loginOnce, setLoginOnce] = useState(false);

  // No login type until the user picks one; the steps appear only after that.
  const [loginType, setLoginType] = useState(saved.loginType || null);
  const [profiles, setProfiles] = useState([]);
  const [projectId, setProjectId] = useState(saved.projectId || '');
  const activeProfile = profiles.find((p) => p.id === projectId) || null;
  // Dev reads URLs from the profile; UI stays manual (blank URLs) until its URLs are provided.
  const [envName, setEnvName] = useState(saved.envName || '');
  // The chosen environment's base URL is exposed as `dev` for stepUrl; UI means no profile URLs at all.
  const stepProfile = activeProfile && envName !== 'ui'
    ? { ...activeProfile, environments: { dev: (activeProfile.environments || {})[envName] } }
    : null;
  // Loads the project list from the backend and returns it.
  const [profilesError, setProfilesError] = useState('');
  const loadProfiles = () => {
    setProfilesError('');
    return fetch('/api/auth-profiles')
      .then((r) => {
        if (!r.ok) throw new Error(`status ${r.status}`);
        return r.json();
      })
      .then((d) => {
        if (!Array.isArray(d.profiles)) throw new Error('unexpected reply');
        setProfiles(d.profiles);
        return d.profiles;
      })
      .catch(() => {
        setProfiles([]);
        setProfilesError(t('ru.profilesError'));
        return [];
      });
  };
  useEffect(() => {
    // Nothing is selected on open. The user picks a project, then an environment, and only then do the
    // project's login steps fill in.
    loadProfiles();
  }, []);

  // Only these environments can be picked for a run. UAT and Production stay configurable in Projects
  // but are not selectable here.
  const envOptionState = (id) => {
    if (!RUNNABLE_ENVS.includes(id)) return { disabled: true, note: ` — ${t('ru.notEnabled')}` };
    if (activeProfile && !(activeProfile.environments || {})[id]) return { disabled: true, note: ` — ${t('ru.noUrlSaved')}` };
    return { disabled: false, note: '' };
  };

  // A project brings its own login type, token handling and steps; the environment decides which URLs fill in.
  const stepProfileFor = (prof, env) =>
    prof && env !== 'ui' ? { ...prof, environments: { dev: (prof.environments || {})[env] } } : null;
  const handleProjectChange = (id, list = profiles) => {
    const prof = list.find((p) => p.id === id) || null;
    setProjectId(id);
    setSelectedEndpointIndex('');
    if (!prof) {
      setSteps([]);
      return;
    }
    const lt = prof.loginType === 'email' ? 'email' : 'otp';
    const mode = ['bearer', 'cookie', 'session'].includes(prof.tokenHandling) ? prof.tokenHandling : 'bearer';
    setLoginType(lt);
    setTokenHandling(mode);
    // The order of the two dropdowns does not matter: if an environment is already chosen and this project
    // has a URL for it, the steps fill in now. Otherwise the environment resets and the steps stay empty.
    const keepEnv = envName && envName !== 'ui' && (prof.environments || {})[envName] ? envName : '';
    if (keepEnv) {
      setSteps(applyTokenHandling(lt === 'email' ? createEmailLoginSteps(stepProfileFor(prof, keepEnv)) : createOtpLoginSteps(stepProfileFor(prof, keepEnv)), mode));
    } else {
      if (envName !== 'ui') setEnvName('');
      setSteps([]);
    }
  };
  // Choosing the environment is what fills in the project's steps (URLs, Bearer header, OTP fields).
  const handleEnvChange = (next) => {
    setEnvName(next);
    setSelectedEndpointIndex('');
    if (!next) {
      setSteps([]);
      return;
    }
    if (activeProfile && next !== 'ui') {
      const lt = activeProfile.loginType === 'email' ? 'email' : 'otp';
      const mode = ['bearer', 'cookie', 'session'].includes(activeProfile.tokenHandling) ? activeProfile.tokenHandling : 'bearer';
      const useProf = stepProfileFor(activeProfile, next);
      setLoginType(lt);
      setTokenHandling(mode);
      setSteps(applyTokenHandling(lt === 'email' ? createEmailLoginSteps(useProf) : createOtpLoginSteps(useProf), mode));
    } else if (loginType) {
      setSteps(applyTokenHandling(loginType === 'email' ? createEmailLoginSteps(null) : createOtpLoginSteps(null), tokenHandling || 'bearer'));
    }
  };
  const [steps, setSteps] = useState(saved.steps || []);

  const [testType, setTestType] = useState(saved.testType || 'smoke');
  const [executionMode, setExecutionMode] = useState(saved.executionMode || 'once');
  const [vus, setVus] = useState(saved.vus ?? 10);
  const [duration, setDuration] = useState(saved.duration || '15s');
  const [iterationsPerVu, setIterationsPerVu] = useState(saved.iterationsPerVu ?? 1);

  const [targetRps, setTargetRps] = useState('50');
  const [targetVUs, setTargetVUs] = useState('10');
  const [expectedAvgMs, setExpectedAvgMs] = useState('500');
  const [expectedP95Ms, setExpectedP95Ms] = useState('1000');
  const [expectedErrorPct, setExpectedErrorPct] = useState('1');
  const [requiredFieldsText, setRequiredFieldsText] = useState('');
  const [rlStrategy, setRlStrategy] = useState(saved.rlStrategy || 'observe'); // 'respect' | 'observe' | 'stress'
  const [rlMode, setRlMode] = useState(saved.rlMode || 'hybrid');
  const [rlMaxReqs, setRlMaxReqs] = useState(saved.rlMaxReqs ?? '');
  const [rlWindowSec, setRlWindowSec] = useState(saved.rlWindowSec ?? '60');
  const [rlScope, setRlScope] = useState(saved.rlScope || 'unknown');
  const [rlMaxRetries, setRlMaxRetries] = useState(saved.rlMaxRetries ?? '2');
  const [traceFilter, setTraceFilter] = useState('ALL');
  const [expandedTraceIdx, setExpandedTraceIdx] = useState(null);
  const [lastRunPayload, setLastRunPayload] = useState(null); // used by "Run again"

  // "Multiple APIs" supports Smoke tests only: keep the scenario on Smoke while that tab is open.
  useEffect(() => {
    if (runnerMode !== 'multi-api' || testType === 'smoke') return;
    setTestType('smoke');
    const def = SCENARIO_DEFAULTS.smoke;
    if (def) {
      setExecutionMode(def.executionMode);
      setVus(def.vus);
      setDuration(def.duration);
    }
  }, [runnerMode, testType]);

  useEffect(() => {
    if (!requestedScenario?.type) return;
    const nextType = requestedScenario.type;
    setTestType(nextType);
    const def = SCENARIO_DEFAULTS[nextType];
    if (def) {
      setExecutionMode(def.executionMode);
      setVus(def.vus);
      setDuration(def.duration);
      if (nextType === 'simultaneous') setIterationsPerVu(1);
    }
  }, [requestedScenario]);

  const [terminalTab, setTerminalTab] = useState('console'); // 'console' | 'trace'
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [savedPresets, setSavedPresets] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('k6-api-runner-presets') || '[]');
    } catch (_) {
      return [];
    }
  });
  const [selectedPresetName, setSelectedPresetName] = useState('');
  const [dbConnections, setDbConnections] = useState([]);
  const [dbConnectionId, setDbConnectionId] = useState(saved.dbConnectionId || 'auto');

  useEffect(() => {
    fetch('/api/db/connections')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.connections)) {
          setDbConnections(data.connections);
        }
      })
      .catch(() => {});
  }, []);
  const [usePicker, setUsePicker] = useState(false); // false = type the URL, true = pick from the list
  const [endpointSearch, setEndpointSearch] = useState('');
  const [selectedEndpointIndex, setSelectedEndpointIndex] = useState('');

  const exampleForUrl = url.trim() ? fleetmateExamples[fleetmateKey(method, url)] || null : null;

  // Endpoints for the picker come from the selected project, with the chosen environment's base URL.
  // Fleet Mate keeps its built-in catalogue (the host is swapped for the chosen environment).
  const pickerBase = stepProfile && stepProfile.environments && stepProfile.environments.dev && stepProfile.environments.dev.baseUrl;
  const savedProjectEndpoints = !activeProfile
    ? []
    : (Array.isArray(activeProfile.endpoints) ? activeProfile.endpoints : []).map((e) => ({
        module: e.module || 'general',
        method: e.method,
        url: (pickerBase || '') + e.path,
        permission: null,
      }));
  const pickerEndpoints = !activeProfile
    ? []
    : activeProfile.id === 'fleetmate'
      ? [
          ...FLEETMATE_ENDPOINTS.map((item) => ({
            ...item,
            url: pickerBase ? pickerBase + item.url.replace(/^https?:\/\/[^/]+/, '') : item.url,
          })),
          ...savedProjectEndpoints,
        ].filter((item, i, arr) => {
          const path = String(item.url).replace(/^https?:\/\/[^/]+/i, '');
          return arr.findIndex((o) => o.method === item.method && String(o.url).replace(/^https?:\/\/[^/]+/i, '') === path) === i;
        })
      : savedProjectEndpoints;

  const endpointSearchTerm = endpointSearch.trim().toLowerCase();
  const filteredEndpoints = pickerEndpoints.map((item, idx) => ({ item, idx })).filter(
    ({ item }) => !endpointSearchTerm || `${item.module} ${item.method} ${item.url}`.toLowerCase().includes(endpointSearchTerm)
  );
  const endpointGroups = filteredEndpoints.reduce((acc, entry) => {
    (acc[entry.item.module] ||= []).push(entry);
    return acc;
  }, {});

  const handleEndpointPick = (value) => {
    setSelectedEndpointIndex(value);
    const item = pickerEndpoints[Number(value)];
    if (!item) return;
    setMethod(item.method);
    setUrl(item.url);
  };
  const [localCleared, setLocalCleared] = useState(false);
  const logEndRef = useRef(null);

  const visibleLogs = localCleared ? [] : logs;

  useEffect(() => {
    setLocalCleared(false);
  }, [logs.length]);

  useEffect(() => {
    if (logEndRef.current && terminalTab === 'console') {
      logEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleLogs.length, terminalTab]);

  const parsedTraces = localCleared
    ? []
    : (traces.length > 0
        ? traces
        : visibleLogs
            .filter((l) => l.includes('[K6_TRACE]'))
            .map((l) => {
              try {
                let raw = l.slice(l.indexOf('[K6_TRACE]') + 10).trim();
                const srcIdx = raw.lastIndexOf('" source=');
                if (srcIdx !== -1) raw = raw.slice(0, srcIdx);
                if (raw.includes('\\"')) raw = raw.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
                return JSON.parse(raw);
              } catch (_) {
                return null;
              }
            })
            .filter(Boolean));

  // Time each trace row was first seen, so the live graph can show requests/sec over time.
  const [traceArrivals, setTraceArrivals] = useState([]);
  useEffect(() => {
    setTraceArrivals((prev) => {
      const n = parsedTraces.length;
      if (n === prev.length) return prev;
      if (n < prev.length) return prev.slice(0, n);
      return [...prev, ...Array.from({ length: n - prev.length }, () => Date.now())];
    });
  }, [parsedTraces.length]);

  // One point per second using live [K6_STATS] stream (unbounded) with trace-row fallback.
  const liveSeries = (() => {
    if (!localCleared && livePoints.length > 0) return livePoints;
    if (!parsedTraces.length) return [];
    const times = parsedTraces.map((r, i) => Number(r.ts) || traceArrivals[i] || Date.now());
    const start = Math.min(...times);
    const buckets = new Map();
    parsedTraces.forEach((row, i) => {
      const sec = Math.max(0, Math.floor((times[i] - start) / 1000));
      const b = buckets.get(sec) || {
        sec,
        count: 0,
        success: 0,
        failed: 0,
        http429: 0,
        http500: 0,
        durations: [],
      };
      b.count += 1;
      if (row.result === 'PASS') b.success += 1;
      else b.failed += 1;
      if (Number(row.status) === 429) b.http429 += 1;
      if (Number(row.status) >= 500) b.http500 += 1;
      b.durations.push(Number(row.durationMs) || 0);
      buckets.set(sec, b);
    });
    return [...buckets.values()]
      .sort((a, b) => a.sec - b.sec)
      .map((b) => {
        const sorted = [...b.durations].sort((x, y) => x - y);
        const avgMs = sorted.length ? Math.round(sorted.reduce((s, v) => s + v, 0) / sorted.length) : 0;
        const p95Ms = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)] : 0;
        const p99Ms = sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(0.99 * sorted.length) - 1)] : 0;
        return {
          second: `${b.sec}s`,
          rps: b.count,
          successRps: b.success,
          failedRps: b.failed,
          http429: b.http429,
          http500: b.http500,
          avgMs,
          p95Ms,
          p99Ms,
        };
      });
  })();

  const filteredTraces = parsedTraces.filter((row) => {
    const st = Number(row.status);
    const errText = String(row.response || '').toLowerCase();
    if (traceFilter === 'SUCCESS') return row.result === 'PASS';
    if (traceFilter === '429') return st === 429;
    if (traceFilter === '500') return st >= 500;
    if (traceFilter === 'TIMEOUT') return errText.includes('timeout');
    if (traceFilter === 'NETWORK') return st === 0 && !errText.includes('timeout');
    return true;
  });

  // Every field a preset controls is listed here, so applying one always gives the same result
  // (no stale duration / iterations left over from before).
  const quickPresets = [
    { id: 'quick-1', label: t('runner.preset1'), desc: t('ru.qp1'), testType: 'smoke', executionMode: 'once', vus: 1, duration: '30s', iterationsPerVu: 1 },
    { id: 'burst-10', label: t('runner.preset10'), desc: t('ru.qp2'), testType: 'simultaneous', executionMode: 'per-vu', vus: 10, duration: '5m', iterationsPerVu: 1 },
    { id: 'sim-100', label: t('runner.preset100'), desc: t('ru.qp3'), testType: 'simultaneous', executionMode: 'per-vu', vus: 100, duration: '5m', iterationsPerVu: 1 },
    { id: 'sim-1000', label: t('ru.qpl4'), desc: t('ru.qp4'), testType: 'simultaneous', executionMode: 'per-vu', vus: 1000, duration: '5m', iterationsPerVu: 1 },
    { id: 'scale-1000', label: t('runner.preset1000'), desc: t('ru.qp5'), testType: 'tiered', executionMode: 'loop', vus: 1000, duration: '10m', iterationsPerVu: 1 },
  ];

  const applyQuickPreset = (presetId) => {
    const p = quickPresets.find((x) => x.id === presetId);
    if (!p) return;
    setTestType(p.testType);
    setExecutionMode(p.executionMode);
    setVus(p.vus);
    setDuration(p.duration);
    setIterationsPerVu(p.iterationsPerVu);
  };

  // Which preset (if any) matches the current settings. Derived, so it clears by itself
  // as soon as the user edits a value by hand.
  const activePreset =
    quickPresets.find(
      (p) =>
        testType === p.testType &&
        executionMode === p.executionMode &&
        Number(vus) === p.vus &&
        (p.executionMode === 'per-vu' ? Number(iterationsPerVu) === p.iterationsPerVu : true) &&
        (p.executionMode === 'loop' ? duration === p.duration : true)
    ) || null;

  const formatJsonField = (text, setter) => {
    try {
      setter(JSON.stringify(JSON.parse(text), null, 2));
    } catch (_) { }
  };

  // Returns an error message for invalid JSON, or null if the text is empty or valid.
  const getJsonError = (text) => {
    if (!String(text || '').trim()) return null;
    try {
      JSON.parse(text);
      return null;
    } catch (err) {
      return `${t('ru.invalidJson')}: ${err.message}`;
    }
  };

  const headersError = runnerMode === 'dynamic-single' ? getJsonError(headersJson) : null;
  const payloadError =
    runnerMode === 'dynamic-single' && method !== 'GET' && method !== 'DELETE' ? getJsonError(payloadJson) : null;
  const multiJsonErrors = runnerMode === 'multi-api' && multiApis.some((a) => a.enabled && (jsonError(a.headersText) || ((a.method !== 'GET' && a.method !== 'DELETE') && jsonError(a.payloadText))));
  const hasJsonErrors = Boolean(headersError || payloadError || multiJsonErrors);

  // Run summary computed from live [K6_STATS] (all requests) with trace-row fallback.
  const summary = (() => {
    if (!localCleared && liveStats && liveStats.total > 0) {
      const total = liveStats.total;
      const failed = liveStats.failed;
      const avg = liveStats.avgMs || 0;
      const p95 = liveStats.p95Ms || 0;
      const avgLimit = Number(expectedAvgMs);
      const p95Limit = Number(expectedP95Ms);
      const errorLimit = Number(expectedErrorPct);
      const errorPct = (failed / total) * 100;
      return {
        total,
        failed,
        errorRate: errorPct,
        avg: Math.round(avg),
        p95: Math.round(p95),
        avgLimit,
        p95Limit,
        errorLimit,
        slaPass: avg <= avgLimit && p95 <= p95Limit && errorPct <= errorLimit,
      };
    }
    const rows = parsedTraces;
    if (!rows.length) return null;
    const durations = rows.map((r) => Number(r.durationMs)).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
    const total = rows.length;
    const failed = rows.filter((r) => r.result !== 'PASS').length;
    const avg = durations.length ? durations.reduce((s, n) => s + n, 0) / durations.length : 0;
    const p95 = durations.length ? durations[Math.min(durations.length - 1, Math.ceil(0.95 * durations.length) - 1)] : 0;
    const avgLimit = Number(expectedAvgMs);
    const p95Limit = Number(expectedP95Ms);
    const errorLimit = Number(expectedErrorPct);
    const errorPct = (failed / total) * 100;
    const slaPass = avg <= avgLimit && p95 <= p95Limit && errorPct <= errorLimit;
    return {
      total,
      failed,
      errorRate: (failed / total) * 100,
      avg: Math.round(avg),
      p95: Math.round(p95),
      avgLimit,
      p95Limit,
      errorLimit,
      slaPass,
    };
  })();

  // Saved presets: store the single-URL builder config and the load settings in localStorage.
  const persistPresets = (next) => {
    setSavedPresets(next);
    localStorage.setItem('k6-api-runner-presets', JSON.stringify(next));
  };

  const handleSavePreset = () => {
    const name = window.prompt(t('ru.presetNamePrompt'), selectedPresetName || '');
    if (!name || !name.trim()) return;
    const preset = {
      name: name.trim(),
      config: { runnerMode, channel, method, url, authMode, expectedStatusStr, headersJson, payloadJson, testType, executionMode, vus, duration, targetRps, targetVUs, expectedAvgMs, expectedP95Ms },
    };
    const next = [...savedPresets.filter((p) => p.name !== preset.name), preset];
    persistPresets(next);
    setSelectedPresetName(preset.name);
  };

  const handleLoadPreset = (name) => {
    setSelectedPresetName(name);
    const preset = savedPresets.find((p) => p.name === name);
    if (!preset) return;
    const c = preset.config;
    if (c.runnerMode !== undefined) setRunnerMode(c.runnerMode);
    if (c.channel !== undefined) setChannel(c.channel);
    if (c.method !== undefined) setMethod(c.method);
    if (c.url !== undefined) setUrl(c.url);
    if (c.authMode !== undefined) setAuthMode(c.authMode);
    if (c.expectedStatusStr !== undefined) setExpectedStatusStr(c.expectedStatusStr);
    if (c.headersJson !== undefined) setHeadersJson(c.headersJson);
    if (c.payloadJson !== undefined) setPayloadJson(c.payloadJson);
    if (c.testType !== undefined) setTestType(c.testType);
    if (c.executionMode !== undefined) setExecutionMode(c.executionMode);
    if (c.vus !== undefined) setVus(c.vus);
    if (c.duration !== undefined) setDuration(c.duration);
    if (c.targetRps !== undefined) setTargetRps(c.targetRps);
    if (c.targetVUs !== undefined) setTargetVUs(c.targetVUs);
    if (c.expectedAvgMs !== undefined) setExpectedAvgMs(c.expectedAvgMs);
    if (c.expectedP95Ms !== undefined) setExpectedP95Ms(c.expectedP95Ms);
  };

  const handleDeletePreset = () => {
    if (!selectedPresetName) return;
    persistPresets(savedPresets.filter((p) => p.name !== selectedPresetName));
    setSelectedPresetName('');
  };

  // Export the parsed trace rows as a CSV file.
  const handleExportCsv = () => {
    if (!parsedTraces.length) return;
    const cols = ['vu', 'channel', 'account', 'method', 'url', 'status', 'durationMs', 'result', 'response'];
    const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [cols.join(','), ...parsedTraces.map((r) => cols.map((c) => escape(r[c])).join(','))];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `k6-trace-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const handleCopyLogs = async () => {
    if (!visibleLogs.length) return;
    await navigator.clipboard.writeText(visibleLogs.join('\n'));
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1500);
  };

  const handleChannelChange = (ch) => {
    setChannel(ch);
  };

  // "data.token, data.user.id" -> ["data.token", "data.user.id"]; these fields must exist in the JSON response.
  const parseFieldList = (str) =>
    String(str || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const parseStatuses = (str) =>
    String(str || '200,201')
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n));

  const dialog = useDialog();
  const handleStart = async (e) => {
    e.preventDefault();
    // Production needs written approval before any load is sent to it.
    if (envName === 'production' && !(await dialog.confirm({ message: t('ru.prodConfirm'), tone: 'danger' }))) {
      return;
    }
    const env = channel === 'mobile' ? 'logistic' : 'local';

    try {
      let dynamicSteps = [];
      if (runnerMode === 'multi-api') {
        const chosen = multiApis.filter((a) => a.enabled);
        if (chosen.length === 0 || chosen.some((a) => !a.url.trim())) {
          await dialog.notify({ message: t('ru.alertMultiUrl'), tone: 'warning' });
          return;
        }
        if (chosen.some((a) => urlProblem(a.url))) {
          await dialog.notify({ message: t('ru.alertMultiScheme'), tone: 'warning' });
          return;
        }
        dynamicSteps = chosen.map((a, idx) => ({
          id: `api-${idx + 1}`,
          name: a.name.trim() || `${a.method} ${a.url.trim()}`,
          method: a.method,
          url: a.url.trim(),
          headers: a.headersText.trim() ? JSON.parse(a.headersText) : {},
          payload: a.method !== 'GET' && a.method !== 'DELETE' && a.payloadText.trim() ? JSON.parse(a.payloadText) : null,
          authRequired: a.authMode === 'bearer' || a.authMode === 'cookie',
          authMode: a.authMode === 'cookie' && a.cookieHeader.trim() ? 'cookie-manual' : a.authMode,
          bearerToken: a.authMode === 'bearer' ? a.bearerToken.trim() : null,
          cookieHeader: a.authMode === 'cookie' ? a.cookieHeader.trim() : null,
          expectedStatus: parseStatuses(a.expectedStatus),
          thinkTimeMs: Math.max(0, Number(multiGapMs) || 0),
        }));
      } else if (runnerMode === 'dynamic-single') {
        if (!url.trim()) {
          await dialog.notify({ message: t('ru.alertNoUrl'), tone: 'warning' });
          return;
        }
        const hdrs = headersJson.trim() ? JSON.parse(headersJson) : {};
        const pld = method !== 'GET' && method !== 'DELETE' && payloadJson.trim() ? JSON.parse(payloadJson) : null;
        dynamicSteps = [
          {
            id: 'dynamic-step-1',
            name: `${method} ${url.trim()}`,
            method,
            url: url.trim(),
            headers: hdrs,
            payload: pld,
            authRequired: authMode === 'bearer' || authMode === 'cookie' || authMode === 'multi-user-jwt',
            authMode: authMode === 'cookie' && cookieHeader.trim() ? 'cookie-manual' : authMode,
            dynamicAuth: authMode === 'multi-user-jwt'
              ? {
                  loginUrl: multiAuthLoginUrl.trim() || undefined,
                  refreshUrl: multiAuthRefreshUrl.trim() || undefined,
                  tokenPath: multiAuthTokenPath.trim() || undefined,
                  refreshTokenPath: multiAuthRefreshPath.trim() || undefined,
                }
              : null,
            bearerToken: authMode === 'bearer' ? bearerToken.trim() : null,
            cookieHeader: authMode === 'cookie' ? cookieHeader.trim() : null,
            expectedStatus: parseStatuses(expectedStatusStr),
            requiredFields: parseFieldList(requiredFieldsText),
          },
        ];
      } else {
        if (!loginType || steps.length === 0) {
          await dialog.notify({ message: t('ru.alertNoLogin'), tone: 'warning' });
          return;
        }
        if (steps.some((st) => !String(st.url || '').trim())) {
          await dialog.notify({ message: t('ru.alertStepUrl'), tone: 'warning' });
          return;
        }
        dynamicSteps = steps.map((st, idx) => ({
          id: `step-${idx + 1}`,
          name: st.name || `Step ${idx + 1}`,
          method: st.method,
          url: st.url.trim(),
          headers: st.headersText.trim() ? JSON.parse(st.headersText) : {},
          payload: st.method !== 'GET' && st.method !== 'DELETE' && st.payloadText.trim() ? JSON.parse(st.payloadText) : null,
          extractVars: st.extractVarsText.trim() ? JSON.parse(st.extractVarsText) : {},
          authRequired: Boolean(st.authRequired || st.bearerToken || st.cookieHeader),
          bearerToken: st.bearerToken || null,
          cookieHeader: st.cookieHeader || null,
          isRefresh: Boolean(st.isRefresh),
          expectedStatus: parseStatuses(st.expectedStatus),
          skipForRoles: Array.isArray(st.skipForRoles) && st.skipForRoles.length ? st.skipForRoles : null,
        }));
      }

      for (const st of dynamicSteps) {
        if (st.url) {
          await fetch('/api/ratelimit/endpoints', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: st.url,
              method: st.method || 'GET',
              mode: rlStrategy === 'stress' ? 'auto' : (rlMaxReqs !== '' ? rlMode : 'auto'),
              protectionEnabled: rlStrategy === 'respect',
              manualConfig: {
                maxRequests: rlMaxReqs !== '' ? Number(rlMaxReqs) : null,
                windowSec: Number(rlWindowSec) || 60,
                scope: rlScope,
                safetyMarginPct: 10,
                maxRetries: Number(rlMaxRetries) || 0,
                respectCooldown: rlStrategy === 'respect',
              },
            }),
          }).catch(() => {});
        }
      }

      const runPayload = {
        channel,
        env,
        testType,
        executionMode,
        vus: Number(vus),
        duration,
        iterationsPerVu: Number(iterationsPerVu),
        targetRps: targetRps ? Number(targetRps) : null,
        targetVUs: targetVUs ? Number(targetVUs) : null,
        rateLimitStrategy: rlStrategy,
        rateLimitProtection: rlStrategy === 'respect',
        rateLimitMaxRetries: Number(rlMaxRetries) || 0,
        dbConnectionId,
        trace: true,
        dynamicSpec: {
          id: 'dynamic',
          name: runnerMode === 'dynamic-flow' ? scenarioName : runnerMode === 'multi-api' ? `Multiple APIs (${dynamicSteps.length})` : `${method} ${url}`,
          channel,
          env,
          testType,
          thresholds: {
            p95: Number(expectedP95Ms) || 1000,
            p99: 2000,
            errorRate: Number(expectedErrorPct) || 0,
          },
          execution: { vus: Number(vus), duration },
          loginOnce: runnerMode === 'dynamic-flow' && loginOnce,
          independentSteps: runnerMode === 'multi-api',
          steps: dynamicSteps,
        },
      };
      setLastRunPayload(runPayload);
      onRunTest(runPayload);
    } catch (err) {
      await dialog.notify({ message: `${t('ru.alertBadJson')}: ${err.message}`, tone: 'danger' });
    }
  };

  const updateStep = (idx, field, val) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: val } : s)));
  };

  // Optional refresh step: off by default, because the form runs every step on every iteration.
  const hasRefreshStep = steps.some((s) => s.isRefresh);
  const toggleRefreshStep = (on) => {
    setSteps((prev) => {
      if (!on) return prev.filter((s) => !s.isRefresh);
      if (prev.some((s) => s.isRefresh)) return prev;
      const refresh = {
        name: 'Step: Refresh Token (optional)',
        method: 'POST',
        url: stepUrl(stepProfile, 'refresh'),
        headersText: '{\n  "Content-Type": "application/json"\n}',
        payloadText: bodiesFor(stepProfile).refresh.payload,
        extractVarsText: bodiesFor(stepProfile).refresh.extract,
        bearerToken: '',
        expectedStatus: '200',
        authRequired: false,
        isRefresh: true,
      };
      // Insert before the last step, so the protected request still runs last.
      const at = Math.max(prev.length - 1, 0);
      return [...prev.slice(0, at), refresh, ...prev.slice(at)];
    });
  };

  return (
    <div className="space-y-6">
      <div role="tablist" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { id: 'dynamic-single', title: t('runner.tabSingleTitle'), desc: t('runner.tabSingleDesc'), icon: Zap },
          { id: 'dynamic-flow', title: t('runner.tabFlowTitle'), desc: t('runner.tabFlowDesc'), icon: Layers },
          { id: 'multi-api', title: t('ru.tabMultiTitle'), desc: t('ru.tabMultiDesc'), icon: ListChecks },
        ].map((tab) => {
          const TabIcon = tab.icon;
          const on = runnerMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setRunnerMode(tab.id)}
              className={`text-left flex items-start gap-3 rounded-2xl border px-4 py-2.5 transition cursor-pointer ${on
                ? 'border-blue-500 bg-blue-600/15 ring-2 ring-blue-500/30 shadow-lg shadow-blue-600/10'
                : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-white/[0.04] hover:border-blue-400/50'}`}
            >
              <span className={`mt-0.5 w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${on ? 'bg-blue-600 text-white' : 'bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300'}`}>
                <TabIcon className="w-4 h-4" />
              </span>
              <span>
                <span className={`block text-sm font-bold ${on ? 'text-blue-700 dark:text-blue-200' : 'text-slate-800 dark:text-slate-100'}`}>{tab.title}</span>
                <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">{tab.desc}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <button
            type="button"
            onClick={() => setPresetsOpen((o) => !o)}
            aria-expanded={presetsOpen}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
              activePreset
                ? 'border-blue-500 bg-blue-600 text-white shadow'
                : 'border-blue-400/30 bg-blue-600/15 hover:bg-blue-600/25 text-blue-700 dark:text-blue-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            {activePreset ? (
              <span className="max-w-[260px] truncate">{t('ru.quickStartBtn')}: {activePreset.label}</span>
            ) : (
              t('ru.quickStartBtn')
            )}
            <ChevronDown className={`w-4 h-4 transition ${presetsOpen ? 'rotate-180' : ''}`} />
          </button>
          {presetsOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setPresetsOpen(false)} />
              <div className="absolute left-0 top-full mt-2 z-40 w-[min(92vw,420px)] rounded-2xl border border-blue-400/25 bg-white dark:bg-[#10204a] shadow-2xl shadow-black/40 p-2">
                <div className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.readyMade')}</div>
                {quickPresets.map((pr) => {
                  const on = activePreset?.id === pr.id;
                  return (
                    <button
                      type="button"
                      key={pr.id}
                      aria-pressed={on}
                      onClick={() => { applyQuickPreset(pr.id); setPresetsOpen(false); }}
                      className={`w-full text-left rounded-xl px-3 py-2.5 transition flex items-start justify-between gap-3 ${
                        on ? 'bg-blue-500/15 ring-1 ring-blue-500/40' : 'hover:bg-blue-50 dark:hover:bg-blue-500/15'
                      }`}
                    >
                      <span>
                        <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{pr.label}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">{pr.desc}</span>
                      </span>
                      {on && <span className="text-blue-500 font-bold">✓</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={showAdvanced}
          onClick={() => setUiMode(showAdvanced ? 'quick' : 'advanced')}
          className="inline-flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200"
          title={t('ru.advTitle')}
        >
          {t('ru.advOptions')}
          <span className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${showAdvanced ? 'bg-blue-600' : 'bg-slate-300 dark:bg-white/20'}`}>
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition ${showAdvanced ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </span>
        </button>
      </div>

      <form onSubmit={handleStart} className="grid grid-cols-1 gap-6">
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">1</span>
              <Layers className="w-5 h-5 text-indigo-500" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{runnerMode === 'dynamic-flow' ? t('runner.flowCardTitle') : runnerMode === 'multi-api' ? t('ru.multiCardTitle') : t('runner.singleCardTitle')}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="flex rounded-lg bg-slate-100 dark:bg-[#18295a] p-1">
                {['website', 'mobile'].map((ch) => (
                  <button
                    type="button"
                    key={ch}
                    onClick={() => handleChannelChange(ch)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold uppercase transition ${channel === ch ? 'bg-blue-600 text-white shadow' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                  >
                    {t(`ru.ch_${ch}`)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {runnerMode === 'multi-api' ? (
            <MultiApiPanel apis={multiApis} setApis={setMultiApis} gapMs={multiGapMs} setGapMs={setMultiGapMs} />
          ) : runnerMode !== 'dynamic-flow' ? (
            <div className="flex flex-col gap-5">
              <div className="order-3 flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-white/10 -mb-1">
                {[
                  { id: 'auth', label: t('ru.tabAuth'), dot: authMode !== 'none' ? 'bg-blue-500' : '' },
                  { id: 'body', label: t('ru.tabBody'), dot: (headersError || payloadError) ? 'bg-rose-500' : '' },
                  ...(showAdvanced ? [{ id: 'checks', label: t('ru.tabChecks'), dot: requiredFieldsText.trim() ? 'bg-blue-500' : '' }] : []),
                ].map((tb) => (
                  <button
                    key={tb.id}
                    type="button"
                    onClick={() => setReqTab(tb.id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition ${rt === tb.id ? 'border-blue-500 text-blue-600 dark:text-blue-300' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100'}`}
                  >
                    {tb.label}
                    {tb.dot && <span className={`w-1.5 h-1.5 rounded-full ${tb.dot}`} />}
                  </button>
                ))}
              </div>
              {rt === 'auth' && (<div className="grid grid-cols-1 sm:grid-cols-2 gap-4 order-4">

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ru.authLabel')}<InfoTip id="auth" /></label>
                  <select
                    value={authMode}
                    onChange={(e) => setAuthMode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="none">{t('ru.authNone')}</option>
                    <option value="multi-user-jwt">{t('ru.authMulti')}</option>
                    <option value="bearer">{t('ru.authBearer')}</option>
                    <option value="cookie">{t('ru.authCookie')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ru.expStatus')}<InfoTip id="expectedStatus" /></label>
                  <input
                    type="text"
                    value={expectedStatusStr}
                    onChange={(e) => setExpectedStatusStr(e.target.value)}
                    placeholder="200,201"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>)}

              {rt === 'auth' && authMode === 'multi-user-jwt' && (
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 space-y-3 order-5">
                  <div className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                    {t('ru.perUserAuth')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('ru.loginEndpoint')}<InfoTip id="loginUrl" />
                      </label>
                      <input
                        type="text"
                        value={multiAuthLoginUrl}
                        onChange={(e) => setMultiAuthLoginUrl(e.target.value)}
                        placeholder="https://api.example.com/api/auth/login"
                        className="w-full rounded-lg border px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('ru.refreshUrlOpt')}<InfoTip id="refreshUrl" />
                      </label>
                      <input
                        type="text"
                        value={multiAuthRefreshUrl}
                        onChange={(e) => setMultiAuthRefreshUrl(e.target.value)}
                        placeholder="https://api.example.com/api/auth/refresh"
                        className="w-full rounded-lg border px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('ru.accessPaths')}<InfoTip id="accessPath" />
                      </label>
                      <input
                        type="text"
                        value={multiAuthTokenPath}
                        onChange={(e) => setMultiAuthTokenPath(e.target.value)}
                        className="w-full rounded-lg border px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        {t('ru.refreshPaths')}<InfoTip id="refreshPath" />
                      </label>
                      <input
                        type="text"
                        value={multiAuthRefreshPath}
                        onChange={(e) => setMultiAuthRefreshPath(e.target.value)}
                        className="w-full rounded-lg border px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="order-1 flex flex-wrap items-stretch gap-2">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  aria-label={t('ru.ariaMethod')}
                  className="w-28 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-bold text-blue-700 dark:text-blue-300"
                >
                  {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  aria-label={t('ru.ariaUrl')}
                  placeholder="https://api.example.com/api/users"
                  className="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-mono"
                />
                <InfoTip id="requestUrl" className="self-center" />
                <button
                  type="submit"
                  disabled={running || hasJsonErrors}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-blue-600/25 disabled:opacity-50"
                >
                  <Play className="w-4 h-4" /> {running ? t('runner.running') : t('ru.startBtn')}
                </button>
              </div>
              <div className="order-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer mb-2">
                  <input type="checkbox" className="h-4 w-4" checked={usePicker} onChange={(e) => setUsePicker(e.target.checked)} />
                  {t('ru.pickFromProject')}<InfoTip id="usePicker" />
                </label>
                {usePicker && (
                  <div className="mb-2 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={projectId}
                        onChange={(e) => handleProjectChange(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        aria-label={t('ru.ariaProject')}
                      >
                        <option value="">{t('ru.selProject')}</option>
                        {profiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={envName}
                        onChange={(e) => handleEnvChange(e.target.value)}
                        disabled={!projectId}
                        title={projectId ? undefined : t('ru.selProjectTitle')}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:opacity-50 disabled:cursor-not-allowed"
                        aria-label={t('ru.ariaEnv')}
                      >
                        <option value="">{projectId ? t('ru.selEnv') : t('ru.selProjectTitle')}</option>
                        {ENVIRONMENTS.map((env) => {
                          const st = envOptionState(env.id);
                          return (
                            <option key={env.id} value={env.id} disabled={st.disabled}>
                              {env.label}
                              {st.note}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                    {pickerEndpoints.length === 0 && (
                      <p className="text-[11px] text-amber-600">
                        {t('ru.noEndpoints')}
                      </p>
                    )}
                    <input
                      type="text"
                      value={endpointSearch}
                      onChange={(e) => setEndpointSearch(e.target.value)}
                      placeholder={t('ru.searchEp')}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm"
                    />
                    <select
                      value={selectedEndpointIndex}
                      onChange={(e) => handleEndpointPick(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    >
                      <option value="">— {t('ru.selectEp')} ({filteredEndpoints.length}) —</option>
                      {Object.entries(endpointGroups).map(([mod, entries]) => (
                        <optgroup key={mod} label={mod}>
                          {entries.map(({ item, idx }) => (
                            <option key={idx} value={idx}>
                              {item.method} {item.url.replace(/^https?:\/\/[^/]+/, '')}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {selectedEndpointIndex !== '' && pickerEndpoints[Number(selectedEndpointIndex)]?.permission && (
                      <p className="text-[11px] text-slate-500">
                        {t('ru.permission')}: <code>{pickerEndpoints[Number(selectedEndpointIndex)].permission}</code>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {showAdvanced && rt === 'checks' && (<div className="order-10">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t('ru.reqFields')} <span className="font-normal text-slate-400">{t('ru.commaSep')}</span><InfoTip id="requiredFields" />
                </label>
                <input
                  type="text"
                  value={requiredFieldsText}
                  onChange={(e) => setRequiredFieldsText(e.target.value)}
                  placeholder="data.token, data.user.id"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>)}

              {rt === 'auth' && authMode === 'bearer' && (
                <div className="order-5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {t('ru.bearerTokenSent')} <code className="text-blue-600">Authorization: Bearer &lt;token&gt;</code>)<InfoTip id="bearer" />
                  </label>
                  <input
                    type="password"
                    value={bearerToken}
                    onChange={(e) => setBearerToken(e.target.value)}
                    placeholder={t('ru.bearerPh')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {t('ru.sentAs')} <code>Authorization: Bearer &lt;token&gt;</code> {t('ru.bearerNote')}
                  </p>
                </div>
              )}

              {rt === 'auth' && authMode === 'cookie' && (
                <div className="order-5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {t('ru.cookieLabel')} <code className="text-blue-600">Cookie: ...</code> header)<InfoTip id="cookie" />
                  </label>
                  <input
                    type="password"
                    value={cookieHeader}
                    onChange={(e) => setCookieHeader(e.target.value)}
                    placeholder={t('ru.cookiePh')}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {t('ru.cookieTipA')} <code>name=value; name2=value2</code>{t('ru.cookieTipB')} <strong>Multi-Step Flow</strong> {t('ru.cookieTipC')}
                  </p>
                </div>
              )}

              {rt === 'body' && (<div className="grid grid-cols-1 md:grid-cols-2 gap-4 order-7">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">{t('ru.headersJson')}<InfoTip id="headers" /></label>
                    <button type="button" onClick={() => formatJsonField(headersJson, setHeadersJson)} className="text-[11px] text-blue-600 hover:underline">{t('ru.format')}</button>
                  </div>
                  <textarea
                    rows={4}
                    value={headersJson}
                    onChange={(e) => setHeadersJson(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 text-xs font-mono ${headersError ? 'border-rose-400' : 'border-slate-300'}`}
                  />
                  {headersError && <p className="mt-1 text-[11px] text-rose-600">{headersError}</p>}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {t('ru.payloadJson')} <code className="text-blue-600">{'{{vu}}'}</code>, <code className="text-blue-600">{'{{csv.email}}'}</code>)<InfoTip id="payload" />
                    </label>
                    <button type="button" onClick={() => formatJsonField(payloadJson, setPayloadJson)} className="text-[11px] text-blue-600 hover:underline">{t('ru.format')}</button>
                  </div>
                  <textarea
                    rows={4}
                    value={payloadJson}
                    onChange={(e) => setPayloadJson(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 text-xs font-mono ${payloadError ? 'border-rose-400' : 'border-slate-300'}`}
                  />
                  {payloadError && <p className="mt-1 text-[11px] text-rose-600">{payloadError}</p>}
                </div>
              </div>)}

              {rt === 'body' && exampleForUrl && (
                <div className="order-8">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('ru.example')}</span>
                    {exampleForUrl.payload !== null && (
                      <button
                        type="button"
                        onClick={() => setPayloadJson(JSON.stringify(exampleForUrl.payload, null, 2))}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        {t('ru.useExample')}
                      </button>
                    )}
                  </div>
                  {exampleForUrl.payload === null ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t('ru.noBody')}</p>
                  ) : (
                    <pre className="w-full max-h-60 overflow-auto rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0c1a40] px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre">
                      {JSON.stringify(exampleForUrl.payload, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Multi-Step Dynamic Scenario Flow */
            <div className="space-y-4">
              <SectionLabel icon={Layers} title={t('ru.flowSetupT')} hint={t('ru.flowSetupH')} />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {t('ru.scenarioName')}<InfoTip id="scenarioName" />
                  </label>
                  <input
                    type="text"
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                    placeholder={t('ru.scenarioPh')}
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-white px-3.5 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {t('ru.projectLbl')}<InfoTip id="project" />
                  </label>
                  <select
                    value={projectId}
                    onChange={(e) => handleProjectChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-white px-3.5 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">{t('ru.selProject')}</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {t('ru.envUrlSource')}<InfoTip id="environment" />
                  </label>
                  <select
                    value={envName}
                    onChange={(e) => handleEnvChange(e.target.value)}
                    disabled={!projectId}
                        title={projectId ? undefined : t('ru.selProjectTitle')}
                        className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-white px-3.5 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="">{projectId ? t('ru.selEnv') : t('ru.selProjectTitle')}</option>
                    {ENVIRONMENTS.map((env) => {
                      const st = envOptionState(env.id);
                      return (
                        <option key={env.id} value={env.id} disabled={st.disabled}>
                          {env.label} {t('ru.fromProject')}{st.note}
                        </option>
                      );
                    })}
                    <option value="ui">{t('ru.typeUrlYourself')}</option>
                  </select>
                </div>
              </div>

              {profilesError && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-xs px-4 py-2.5">
                  <span>{profilesError}</span>
                  <button type="button" onClick={loadProfiles} className="px-3 py-1 rounded-lg border border-red-300 dark:border-red-400/40 font-bold cursor-pointer">
                    {t('ru.retry')}
                  </button>
                </div>
              )}
              {!profilesError && projectId && !activeProfile && profiles.length > 0 && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs px-4 py-2.5">
                  {t('ru.projectRemoved')}
                </div>
              )}
              {activeProfile && envName && envName !== 'ui' && !(activeProfile.environments || {})[envName] && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs px-4 py-2.5">
                  {t('ru.noUrlFor', { env: envName })}
                </div>
              )}
              {activeProfile && (
                <div className="rounded-xl border border-indigo-200/60 dark:border-indigo-400/20 bg-indigo-50/60 dark:bg-indigo-500/5 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-5 gap-y-1">
                  <span>
                    <b>{activeProfile.name}</b> {t('ru.settingsColon')}
                  </span>
                  <span>{t('ru.loginLbl')}: {activeProfile.loginType === 'email' ? t('ru.loginEmail') : t('ru.loginOtp')}</span>
                  <span>
                    {t('ru.tokenLbl')}: {{ bearer: t('ru.thBearer'), cookie: t('ru.thCookie'), session: t('ru.thSession') }[activeProfile.tokenHandling] || t('ru.thBearer')}
                  </span>
                  <span className="font-mono">
                    {!envName ? t('ru.chooseEnvFill') : envName === 'ui' ? t('ru.urlTypeYourself') : `${envName}: ${(activeProfile.environments || {})[envName]?.baseUrl || t('ru.noUrlSaved')}`}
                  </span>
                  <span>{t('ru.endpointsCount')}: {pickerEndpoints.length}</span>
                  <span className="text-slate-400">{t('ru.changeUnderProjects')}</span>
                </div>
              )}

              <SectionLabel icon={ShieldAlert} title={t('ru.authSecT')} hint={t('ru.authSecH')} />
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.tokenHandling')}</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { id: 'bearer', label: t('ru.thBearer'), hint: t('ru.thBearerHint'), ready: true },
                    { id: 'cookie', label: t('ru.thCookie'), hint: t('ru.thCookieHint'), ready: true },
                    { id: 'session', label: t('ru.thSession'), hint: t('ru.thSessionHint'), ready: true },
                  ].map((opt) => {
                    const active = tokenHandling === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={!opt.ready}
                        aria-pressed={active}
                        onClick={() => {
                          if (!opt.ready || tokenHandling === opt.id) return;
                          setTokenHandling(opt.id);
                          setSteps((prev) => applyTokenHandling(prev, opt.id));
                        }}
                        className={`text-left rounded-xl border px-4 py-3 transition ${
                          opt.ready ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
                        } ${
                          active
                            ? 'border-indigo-500 bg-indigo-600/10 ring-2 ring-indigo-500/40'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/5'
                        }`}
                      >
                        <div className={`text-sm font-bold ${active ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-100'}`}>
                          {opt.label}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{opt.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.loginTypeLbl')}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      {
                        id: 'otp',
                        label: t('ru.loginOtp'),
                        hint: t('ru.otpHint'),
                      },
                      {
                        id: 'email',
                        label: t('ru.loginEmail'),
                        hint: t('ru.emailHint'),
                      },
                    ].map((opt) => {
                      const active = loginType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            if (loginType === opt.id) return;
                            setLoginType(opt.id);
                            setSteps(applyTokenHandling(opt.id === 'email' ? createEmailLoginSteps(stepProfile) : createOtpLoginSteps(stepProfile), tokenHandling || 'bearer'));
                          }}
                          className={`text-left rounded-xl border px-4 py-3 transition cursor-pointer ${
                            active
                              ? 'border-indigo-500 bg-indigo-600/10 ring-2 ring-indigo-500/40'
                              : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:border-indigo-400/60'
                          }`}
                        >
                          <div className={`text-sm font-bold ${active ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-100'}`}>
                            {opt.label}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{opt.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                  {loginType && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <div className="flex flex-col gap-2">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={hasRefreshStep}
                            onChange={(e) => toggleRefreshStep(e.target.checked)}
                            className="rounded"
                          />
                          {t('ru.inclRefresh')}<InfoTip id="refreshStep" />
                        </label>
                        {/* <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={loginOnce}
                            onChange={(e) => setLoginOnce(e.target.checked)}
                            className="rounded"
                          />
                          {t('ru.loginOnceLbl')}<InfoTip id="loginOnce" />
                        </label>
                        {loginOnce && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xl">
                            {t('ru.loginOnceNote')}
                          </div>
                        )} */}
                      </div>
                    </div>
                  )}
                </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <SectionLabel icon={Play} title={t('ru.stepsT', { count: loginType ? steps.length : 0 })} hint={t('ru.stepsH')} />
                {loginType && steps.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCollapsedSteps(steps.every((_, i) => collapsedSteps[i]) ? {} : Object.fromEntries(steps.map((_, i) => [i, true])))}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
                    >
                      {steps.every((_, i) => collapsedSteps[i]) ? t('ru.expandAll') : t('ru.collapseAll')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSteps((prev) => [...prev, createEmptyStep(prev.length + 1)])}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> {t('ru.addStep')}
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {!loginType && (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    {t('ru.chooseLoginFirst')}
                  </div>
                )}
                {loginType && steps.map((st, idx) => {
                  const isBodyless = st.method === 'GET' || st.method === 'DELETE';
                  return (
                    <div key={idx} className="relative">
                      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#122450]/90 p-4 space-y-3.5 shadow-sm">
                        {/* Step Header Row */}
                        <div className="flex flex-wrap items-center gap-2.5 pb-2.5 border-b border-slate-200/80 dark:border-white/10">
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold shrink-0">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            title={collapsedSteps[idx] ? t('ru.expandStep') : t('ru.collapseStep')}
                            onClick={() => setCollapsedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                            className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
                          >
                            {collapsedSteps[idx] ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                          <div className="flex-1 min-w-[160px]">
                            <input
                              type="text"
                              value={st.name}
                              onChange={(e) => updateStep(idx, 'name', e.target.value)}
                              placeholder={t('ru.stepNamePh', { n: idx + 1 })}
                              className="w-full font-semibold text-sm bg-transparent text-slate-900 dark:text-white border border-transparent hover:border-slate-300 dark:hover:border-white/15 focus:border-indigo-500 focus:bg-white dark:focus:bg-[#0c1a40] rounded-lg px-2 py-1 focus:outline-none transition"
                            />
                          </div>
                          {collapsedSteps[idx] && (
                            <span className="hidden md:inline max-w-[280px] truncate font-mono text-[11px] text-slate-500 dark:text-slate-400" title={st.url}>
                              {st.url || t('ru.noUrlYet')}
                            </span>
                          )}
                          <div className="flex items-center gap-2">
                            <select
                              value={st.method}
                              onChange={(e) => updateStep(idx, 'method', e.target.value)}
                              className="text-xs font-bold bg-white dark:bg-[#0c1a40] text-indigo-600 dark:text-indigo-300 border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                                <option key={m} value={m} className="bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-white">{m}</option>
                              ))}
                            </select>
                            <InfoTip id="stepMethod" />
                            <div className="flex items-center gap-1.5 bg-white dark:bg-[#0c1a40] border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t('ru.statusLbl')}</span><InfoTip id="stepStatus" />
                              <input
                                type="text"
                                value={st.expectedStatus}
                                onChange={(e) => updateStep(idx, 'expectedStatus', e.target.value)}
                                placeholder="200,201"
                                className="w-16 text-xs font-mono bg-transparent text-slate-900 dark:text-white focus:outline-none"
                              />
                            </div>
                            {steps.length > 1 && (
                              <button
                                type="button"
                                title={t('ru.removeStep')}
                                onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {!collapsedSteps[idx] && (<>
                        {/* URL + Bearer Token Row */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              {t('ru.endpointUrl')} <span className="font-normal text-slate-400 dark:text-slate-500">({t('ru.supports')} &#123;&#123;userId&#125;&#125;, &#123;&#123;vu&#125;&#125;)</span><InfoTip id="stepUrl" />
                            </label>
                            <input
                              type="text"
                              value={st.url}
                              onChange={(e) => updateStep(idx, 'url', e.target.value)}
                              placeholder="https://api.example.com/v1/resource"
                              className="w-full text-xs font-mono bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              {t('ru.bearerTokenStep')} <span className="font-normal text-slate-400 dark:text-slate-500">{t('ru.optional')}</span><InfoTip id="stepBearer" />
                            </label>
                            <input
                              type="text"
                              value={st.bearerToken}
                              onChange={(e) => updateStep(idx, 'bearerToken', e.target.value)}
                              placeholder={t('ru.bearerStepPh')}
                              className="w-full text-xs font-mono bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                        </div>

                        {/* Payload & Variable Extraction Row */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {t('ru.reqPayloadJson')}<InfoTip id="stepPayload" />
                              </label>
                              {isBodyless && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                  {t('ru.skippedFor', { method: st.method })}
                                </span>
                              )}
                            </div>
                            <textarea
                              rows={4}
                              disabled={isBodyless}
                              value={isBodyless ? '' : st.payloadText}
                              onChange={(e) => updateStep(idx, 'payloadText', e.target.value)}
                              placeholder={isBodyless ? t('ru.noJsonBody', { method: st.method }) : '{\n  "email": "{{csv.email}}",\n  "password": "{{csv.password}}"\n}'}
                              className={`w-full text-xs font-mono rounded-xl px-3 py-2 border focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed ${isBodyless
                                ? 'bg-slate-100 dark:bg-[#0c1a40]/40 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-white/5 cursor-not-allowed'
                                : 'bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border-slate-300 dark:border-white/10'
                                }`}
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {t('ru.extractVars')}<InfoTip id="stepExtract" />
                              </label>
                              <span className="text-[10px] font-mono text-indigo-500 dark:text-indigo-400">
                                &#123;"var": "json.path"&#125;
                              </span>
                            </div>
                            <textarea
                              rows={4}
                              value={st.extractVarsText}
                              onChange={(e) => updateStep(idx, 'extractVarsText', e.target.value)}
                              placeholder={'{\n  "authToken": "accessToken"\n}'}
                              className="w-full text-xs font-mono bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
                            />
                          </div>
                        </div>
                        </>)}
                      </div>

                      {idx < steps.length - 1 && (
                        <div className="flex justify-center py-1">
                          <div className="w-px h-4 bg-indigo-500/40" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200/70 dark:border-slate-800 pb-3">
            <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">2</span>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('runner.loadScenarioTitle')}</h2>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('runner.testScenario')}<InfoTip id="testScenario" /></label>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {[
                { id: 'smoke', label: t('runner.typeSmoke') },
                { id: 'load', label: t('runner.typeLoad') },
                { id: 'tiered', label: t('runner.typeTiered') },
                { id: 'stress', label: t('runner.typeStress') },
                { id: 'spike', label: t('runner.typeSpike') },
                { id: 'endurance', label: t('runner.typeEndurance') },
                { id: 'simultaneous', label: t('runner.typeSimultaneous') },
              ].filter((opt) => runnerMode !== 'multi-api' || opt.id === 'smoke').map((opt) => {
                const on = testType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setTestType(opt.id);
                      const def = SCENARIO_DEFAULTS[opt.id];
                      if (def) {
                        setExecutionMode(def.executionMode);
                        setVus(def.vus);
                        setDuration(def.duration);
                        if (opt.id === 'simultaneous') setIterationsPerVu(1);
                      }
                    }}
                    className={`text-left rounded-xl border px-3 py-2.5 text-xs font-semibold leading-snug transition cursor-pointer ${on
                      ? 'border-blue-500 bg-blue-600/10 text-blue-700 dark:text-blue-300 ring-2 ring-blue-500/30'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:border-blue-400/60'}`}
                  >
                    {t(`ru.tt_${opt.id}`, { defaultValue: opt.label })}
                  </button>
                );
              })}
            </div>
            {runnerMode === 'multi-api' && (
              <p className="mt-2 text-[11px] font-semibold text-blue-700 dark:text-blue-300">{t('ru.multiSmokeOnly')}</p>
            )}
            {SCENARIO_DEFAULTS[testType]?.desc && (
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {t(`ru.scn_${testType}`, { defaultValue: SCENARIO_DEFAULTS[testType].desc })}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-x-8 gap-y-4">
          <div className="lg:col-span-2 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.executionMode')}<InfoTip id="executionMode" /></label>
            <select
              value={executionMode}
              onChange={(e) => setExecutionMode(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm"
            >
              <option value="once">{t('runner.modeOnce')}</option>
              <option value="per-vu">{t('runner.modePerVu')}</option>
              <option value="loop">{t('runner.modeLoop')}</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.virtualUsers')}<InfoTip id="vus" /></label>
              <input
                type="number"
                min={1}
                max={1200}
                value={vus}
                onChange={(e) => setVus(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {[1, 10, 30, 100, 500, 1000].map((vCount) => (
                  <button
                    key={vCount}
                    type="button"
                    onClick={() => {
                      setVus(vCount);
                      if (vCount > 1 && executionMode === 'once') {
                        setExecutionMode(testType === 'simultaneous' ? 'per-vu' : 'loop');
                        if (testType === 'simultaneous') setIterationsPerVu(1);
                      }
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ${
                      Number(vus) === vCount
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {vCount}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {executionMode === 'per-vu' ? t('runner.itersPerVu') : t('runner.duration')}<InfoTip id="duration" />
              </label>
              {executionMode === 'per-vu' ? (
                <input
                  type="number"
                  min={1}
                  value={iterationsPerVu}
                  onChange={(e) => setIterationsPerVu(e.target.value)}
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              ) : (
                <>
                  <input
                    type="text"
                    value={duration}
                    onChange={(e) => {
                      setDuration(e.target.value);
                      if (executionMode === 'once') setExecutionMode('loop');
                    }}
                    placeholder="30s"
                    className="w-full rounded-lg border px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {['15s', '30s', '1m', '5m', '10m', '30m'].map((durOpt) => (
                      <button
                        key={durOpt}
                        type="button"
                        onClick={() => {
                          setDuration(durOpt);
                          if (executionMode === 'once') setExecutionMode('loop');
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ${
                          String(duration).trim() === durOpt
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                        }`}
                      >
                        {durOpt}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>

          {!showAdvanced && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 rounded-lg bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 px-3 py-2">
              {t('ru.quickView')} {t('ru.switchTo')} <button type="button" onClick={() => setUiMode('advanced')} className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">{t('ru.advancedWord')}</button> {t('ru.toChange')}
            </p>
          )}
          {showAdvanced && (<>
          <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <SlidersHorizontal className="w-3.5 h-3.5" /> {t('ru.advOptions')}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.targetRps')}<InfoTip id="targetRps" /></label>
              <input type="number" value={targetRps} onChange={(e) => setTargetRps(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.targetVus')}<InfoTip id="targetVus" /></label>
              <input type="number" value={targetVUs} onChange={(e) => setTargetVUs(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.maxAvg')}<InfoTip id="maxAvg" /></label>
              <input type="number" value={expectedAvgMs} onChange={(e) => setExpectedAvgMs(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.maxP95')}<InfoTip id="maxP95" /></label>
              <input type="number" value={expectedP95Ms} onChange={(e) => setExpectedP95Ms(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('ru.maxErr')}<InfoTip id="maxError" /></label>
              <input type="number" min={0} step="0.1" value={expectedErrorPct} onChange={(e) => setExpectedErrorPct(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
          </div>

          {/* Inline Dynamic Rate Limit Strategy Controls */}
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-2.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-indigo-200 mb-1">
                {t('ru.rlStrategyLbl')}<InfoTip id="rlStrategy" />
              </label>
              <select
                value={rlStrategy}
                onChange={(e) => setRlStrategy(e.target.value)}
                className="w-full rounded-lg border px-2.5 py-2 text-xs font-semibold"
              >
                <option value="respect">{t('ru.rls1')}</option>
                <option value="observe">{t('ru.rls2')}</option>
                <option value="stress">{t('ru.rls3')}</option>
              </select>
            </div>
            {rlStrategy !== 'stress' && (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">{t('ru.modeLbl')}<InfoTip id="rlMode" /></label>
                  <select value={rlMode} onChange={(e) => setRlMode(e.target.value)} className="w-full rounded-lg border px-2.5 py-1.5 text-xs">
                    <option value="hybrid">{t('ru.mHybrid')}</option>
                    <option value="auto">{t('ru.mAuto')}</option>
                    <option value="manual">{t('ru.mManual')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">{t('ru.scopeLbl')}<InfoTip id="rlScope" /></label>
                  <select value={rlScope} onChange={(e) => setRlScope(e.target.value)} className="w-full rounded-lg border px-2.5 py-1.5 text-xs">
                    <option value="unknown">{t('ru.scUnknown')}</option>
                    <option value="ip">IP</option>
                    <option value="user">{t('ru.scUserOpt')}</option>
                    <option value="api_key">{t('ru.scApiKeyOpt')}</option>
                    <option value="global">{t('ru.scGlobalOpt')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">{t('ru.rlMaxLbl')}<InfoTip id="rlMax" /></label>
                  <input
                    type="number"
                    min={1}
                    placeholder={t('ru.egNum')}
                    value={rlMaxReqs}
                    onChange={(e) => setRlMaxReqs(e.target.value)}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">{t('ru.windowSec')}<InfoTip id="rlWindow" /></label>
                  <input
                    type="number"
                    min={1}
                    value={rlWindowSec}
                    onChange={(e) => setRlWindowSec(e.target.value)}
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                  />
                </div>
                {rlStrategy === 'respect' && (
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">{t('ru.max429')}<InfoTip id="rlRetries" /></label>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      value={rlMaxRetries}
                      onChange={(e) => setRlMaxRetries(e.target.value)}
                      className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Inline Database Load Monitoring Selector */}
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-indigo-200">
              {t('ru.dbMon')}<InfoTip id="dbMonitoring" />
            </label>
            <select
              value={dbConnectionId}
              onChange={(e) => setDbConnectionId(e.target.value)}
              className="w-full rounded-lg border px-2.5 py-2 text-xs font-medium"
            >
              <option value="auto">{t('ru.dbAuto')}</option>
              <option value="none">{t('ru.dbNone')}</option>
              {dbConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.type.toUpperCase()} — {c.name || c.database || c.host} ({c.host || 'URI'}{c.port ? `:${c.port}` : ''})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {dbConnections.length > 0
                ? t('ru.dbHint1')
                : t('ru.dbHint2')}
            </p>
          </div>
          </>)}
          </div>
          <div className="space-y-4 lg:sticky lg:top-24 self-start">

          {executionMode === 'per-vu' && configs?.users?.count > 0 && Number(vus) > configs.users.count && (
            <div className="flex items-start gap-2 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/30 p-2.5 text-xs text-indigo-800 dark:text-indigo-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <code>users.csv</code> {t('ru.csvHas')} <strong>{configs.users.count}</strong> {t('ru.csvAccounts')} <strong>{vus}</strong> {t('ru.csvVusSel')} <strong>Databases &amp; Test Data → Generate CSV ({vus})</strong> {t('ru.csvGo')}
              </span>
            </div>
          )}

          {Number(vus) > 100 && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 p-2.5 text-xs text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{t('runner.highLoadWarning')}</span>
            </div>
          )}

          <div className="rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-400/25 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300">{t('ru.readyToRun')}</div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 font-semibold">
              <span>{runnerMode === 'dynamic-flow' ? t('ru.stepFlow', { count: steps.length }) : runnerMode === 'multi-api' ? t('ru.multiCount', { active: multiApis.filter((a) => a.enabled).length, total: multiApis.length }) : method}</span>
              <span>· {testType}</span>
              <span>· {vus} VU{Number(vus) === 1 ? '' : 's'}</span>
              <span>· {executionMode === 'per-vu' ? `${iterationsPerVu} iter/VU` : duration}</span>
            </div>
            {runnerMode === 'dynamic-single' && (
              <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate" title={url}>{url || t('ru.noTargetUrl')}</div>
            )}
          </div>

          <div className="pt-2 flex gap-2">
            <button
              type="submit"
              disabled={running || hasJsonErrors}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:from-blue-500 hover:to-purple-500 disabled:opacity-50 shadow-md shadow-indigo-500/25"
            >
              <Play className="w-4 h-4" /> {running ? t('runner.running') : t('runner.startTest')}
            </button>
            <button
              type="button"
              onClick={() => lastRunPayload && onRunTest(lastRunPayload)}
              disabled={running || !lastRunPayload}
              title={lastRunPayload ? t('ru.repeatLast') : t('ru.runFirst')}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-40"
            >
              {t('ru.runAgain')}
            </button>
            {running && (
              <button
                type="button"
                onClick={onStopTest}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700"
              >
                <Square className="w-4 h-4" /> {t('runner.stop')}
              </button>
            )}
          </div>
          </div>
          </div>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-white/10">
        {[
          { id: 'live', label: t('ru.tabLive') },
          { id: 'summary', label: t('ru.tabSummary') },
          { id: 'console', label: t('ru.tabConsole') },
        ].map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setResTab(tb.id)}
            className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition ${resTab === tb.id ? 'border-blue-500 text-blue-600 dark:text-blue-300' : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100'}`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {resTab === 'live' && (
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center">3</span>
            {t('ru.liveTitle')}
          </h3>
          <div className="inline-flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${running ? 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/30' : 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${running ? 'bg-amber-400 animate-ping' : 'bg-slate-400'}`} />
              {running ? t('ru.liveWord') : t('ru.idleWord')}
            </span>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {liveSeries.length > 0 ? t('ru.winWord', { n: liveSeries.length }) : t('ru.awaiting')}
            </span>
          </div>
        </div>

        {(() => {
          const last = liveSeries.length > 0 ? liveSeries[liveSeries.length - 1] : null;
          const fmt = (v, d = 0) => (v === undefined || v === null || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(d));
          const tiles = [
            { k: t('ru.kSuccessRps'), v: fmt(last?.successRps, 1), c: 'text-emerald-500' },
            { k: t('ru.kFailedRps'), v: fmt(last?.failedRps, 1), c: last && Number(last.failedRps) > 0 ? 'text-rose-500' : 'text-slate-500 dark:text-slate-300' },
            { k: t('ru.kAvg'), v: fmt(last?.avgMs), c: 'text-sky-500' },
            { k: 'P95 (ms)', v: fmt(last?.p95Ms), c: 'text-amber-500' },
            { k: 'P99 (ms)', v: fmt(last?.p99Ms), c: 'text-indigo-400' },
          ];
          return (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {tiles.map((tile) => (
                <div key={tile.k} className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{tile.k}</div>
                  <div className={`text-xl font-extrabold tabular-nums ${tile.c}`}>{tile.v}</div>
                </div>
              ))}
            </div>
          );
        })()}

        {liveSeries.length === 0 ? (
          <div className="h-48 rounded-xl border border-dashed border-slate-300 dark:border-white/10 flex flex-col gap-1 items-center justify-center text-center px-6 text-xs text-slate-500 dark:text-slate-400">
            {t('ru.noLive')}
          </div>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={liveSeries} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="second" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(99,102,241,0.35)',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line yAxisId="left" type="monotone" dataKey="avgMs" name={t('ru.kAvg')} stroke="#38bdf8" strokeWidth={2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="p95Ms" name="P95 (ms)" stroke="#f59e0b" strokeWidth={2} dot={false} />
                <Line yAxisId="left" type="monotone" dataKey="p99Ms" name="P99 (ms)" stroke="#818cf8" strokeWidth={1.8} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="successRps" name={t('ru.kSuccessRps')} stroke="#10b981" strokeWidth={2} dot={false} />
                <Line yAxisId="right" type="monotone" dataKey="failedRps" name={t('ru.kFailedRps')} stroke="#f43f5e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
      )}

      {resTab === 'summary' && !summary && (
        <div className="glass-card rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          {t('ru.noSummary')}
        </div>
      )}

      {resTab === 'summary' && summary && (
        <div className={`glass-card rounded-2xl p-5 space-y-4 border-l-4 ${summary.slaPass ? '!border-l-emerald-500' : '!border-l-rose-500'}`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t('ru.runSummary')}</h3>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  summary.slaPass
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30'
                }`}
              >
                {summary.slaPass ? t('ru.slaPassT') : t('ru.slaFailT')}
              </span>
            </div>
            {!running && latestRunId && onViewReport && (
              <button
                type="button"
                onClick={onViewReport}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow cursor-pointer"
              >
                {t('ru.viewFull')} &rarr;
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.sRequests')}</div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">{summary.total}</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.sAvgLat')}</div>
              <div className={`text-xl font-extrabold tabular-nums ${summary.avg <= summary.avgLimit ? 'text-emerald-500' : 'text-rose-500'}`}>
                {summary.avg} ms
              </div>
              <div className="text-[10px] text-slate-400">{t('ru.maxWord')} {summary.avgLimit} ms</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.sP95Lat')}</div>
              <div className={`text-xl font-extrabold tabular-nums ${summary.p95 <= summary.p95Limit ? 'text-emerald-500' : 'text-rose-500'}`}>
                {summary.p95} ms
              </div>
              <div className="text-[10px] text-slate-400">{t('ru.maxWord')} {summary.p95Limit} ms</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.sErrRate')}</div>
              <div className={`text-xl font-extrabold tabular-nums ${summary.failed ? 'text-rose-500' : 'text-emerald-500'}`}>
                {summary.errorRate.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-400">{t('ru.maxWord')} {summary.errorLimit}% · {summary.failed} {t('ru.failedWord')}</div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3 py-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('ru.sChannel')}</div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white">{channel === 'mobile' ? t('ru.ch_mobile') : t('ru.ch_website')}</div>
            </div>
          </div>
        </div>
      )}

      {resTab === 'console' && (
      <div className="bg-[#0a1633] rounded-2xl border border-blue-400/15 shadow-xl shadow-black/30 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-900 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <Terminal className="w-3.5 h-3.5 text-emerald-400" /> {t('runner.consoleTitle')}
            </div>
            <div className="flex rounded-md bg-slate-800 p-0.5 ml-2">
              <button
                type="button"
                onClick={() => setTerminalTab('console')}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition ${terminalTab === 'console' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
              >
                {t('runner.rawStream', { count: visibleLogs.length })}
              </button>
              <button
                type="button"
                onClick={() => setTerminalTab('trace')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition ${terminalTab === 'trace' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
              >
                <Table className="w-3 h-3" /> {t('runner.traceTable', { count: parsedTraces.length })}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {running && (
              <button
                type="button"
                onClick={onStopTest}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-[11px] font-bold text-white cursor-pointer"
              >
                <Square className="w-3 h-3" /> {t('runner.stop')}
              </button>
            )}
            {!running && latestRunId && onViewReport && (
              <button
                type="button"
                onClick={onViewReport}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-[11px] font-bold text-white cursor-pointer"
              >
                {t('ru.viewReport')} &rarr;
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyLogs}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-300"
            >
              {copiedLogs ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              {copiedLogs ? t('runner.copied') : t('runner.copy')}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!parsedTraces.length}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-300 disabled:opacity-40"
            >
              {t('ru.exportCsv')}
            </button>
            <button
              type="button"
              onClick={() => setLocalCleared(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-300"
            >
              <Eraser className="w-3 h-3" /> {t('runner.clear')}
            </button>
          </div>
        </div>

        {running && (
          <div className="px-4 pt-2">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-blue-500 to-sky-400 animate-pulse" />
            </div>
            <div className="mt-1 text-[10px] text-slate-400">{t('ru.testRunning', { count: parsedTraces.length })}</div>
          </div>
        )}

        {terminalTab === 'console' ? (
          <div className="h-72 p-4 overflow-y-auto text-xs font-mono leading-relaxed space-y-0.5">
            {visibleLogs.length === 0 ? (
              <div className="text-slate-500">{t('runner.consoleReady')}</div>
            ) : (
              visibleLogs.slice(-500).map((line, i) => {
                const lineNum = Math.max(0, visibleLogs.length - 500) + i + 1;
                const isErr = /error|fail|✗|429|500|502|503/i.test(line);
                const isOk = /\[ok\]|✓|pass|generated|succeeded/i.test(line);
                const colorCls = isErr ? 'text-rose-400' : isOk ? 'text-emerald-400' : 'text-slate-200';
                return (
                  <div key={lineNum} className={`whitespace-pre-wrap break-all ${colorCls}`}>
                    <span className="text-slate-600 select-none mr-2">{String(lineNum).padStart(3, ' ')}│</span>
                    {line}
                  </div>
                );
              })
            )}
            <div ref={logEndRef} />
          </div>
        ) : (
          <div className="h-80 overflow-auto">
            {parsedTraces.length === 0 ? (
              <div className="p-6 text-xs font-mono text-slate-500">{t('runner.noTraces')}</div>
            ) : (
              <div>
                <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 bg-slate-900/95 border-b border-slate-800 sticky top-0 z-20">
                  {[
                    { id: 'ALL', label: t('ru.fAll', { count: parsedTraces.length }) },
                    { id: 'SUCCESS', label: t('ru.fSuccess') },
                    { id: '429', label: 'HTTP 429' },
                    { id: '500', label: 'HTTP 500' },
                    { id: 'TIMEOUT', label: t('ru.fTimeout') },
                    { id: 'NETWORK', label: t('ru.fNetwork') },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTraceFilter(f.id)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                        traceFilter === f.id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-slate-900 text-slate-400 sticky top-9 z-10">
                    <tr>
                      <th className="px-2.5 py-2">VU</th>
                      <th className="px-2.5 py-2">{t('ru.thIter')}</th>
                      <th className="px-2.5 py-2">{t('ru.thAccount')}</th>
                      <th className="px-2.5 py-2">{t('ru.thMethod')}</th>
                      <th className="px-2.5 py-2">{t('ru.thEndpoint')}</th>
                      <th className="px-2.5 py-2">{t('ru.thStatus')}</th>
                      <th className="px-2.5 py-2">{t('ru.thTime')}</th>
                      <th className="px-2.5 py-2">{t('ru.thQueue')}</th>
                      <th className="px-2.5 py-2">{t('ru.thRetries')}</th>
                      <th className="px-2.5 py-2">{t('ru.thRl')}</th>
                      <th className="px-2.5 py-2">{t('ru.thErr')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    {filteredTraces.map((tr, idx) => (
                      <React.Fragment key={idx}>
                        <tr
                          onClick={() => setExpandedTraceIdx(expandedTraceIdx === idx ? null : idx)}
                          className="hover:bg-slate-900/60 cursor-pointer"
                        >
                          <td className="px-2.5 py-2">{tr.vu}</td>
                          <td className="px-2.5 py-2 text-slate-400">{tr.iter ?? 0}</td>
                          <td className="px-2.5 py-2">{tr.account}</td>
                          <td className="px-2.5 py-2 font-bold">{tr.method}</td>
                          <td className="px-2.5 py-2 text-slate-400 max-w-[200px] truncate">{tr.url}</td>
                          <td className={`px-2.5 py-2 font-bold ${tr.status >= 200 && tr.status < 300 ? 'text-emerald-400' : 'text-rose-400'}`}>{tr.status}</td>
                          <td className="px-2.5 py-2">{tr.durationMs} ms</td>
                          <td className="px-2.5 py-2 text-sky-400">{tr.queueWaitMs ?? 0} ms</td>
                          <td className="px-2.5 py-2 text-amber-400">{tr.retries ?? 0}</td>
                          <td className="px-2.5 py-2 text-[11px]">{tr.rateLimitStatus || '-'}</td>
                          <td className="px-2.5 py-2 text-slate-300 max-w-[220px] truncate">{tr.response}</td>
                        </tr>
                        {expandedTraceIdx === idx && (
                          <tr className="bg-slate-900/90">
                            <td colSpan={11} className="px-4 py-2.5 text-[11px] text-slate-300 space-y-1">
                              <div><strong className="text-indigo-400">{t('ru.dEndpoint')}:</strong> {tr.method} {tr.url} | <strong>{t('ru.sChannel')}:</strong> {tr.channel} | <strong>{t('ru.dAccount')}:</strong> {tr.account}</div>
                              <div><strong className="text-indigo-400">{t('ru.dDiag')}:</strong> Status={tr.status} | Duration={tr.durationMs} ms | QueueWait={tr.queueWaitMs ?? 0} ms | Retries={tr.retries ?? 0} | RateLimit={tr.rateLimitStatus || 'UNKNOWN'}</div>
                              <div><strong className="text-indigo-400">{t('ru.dResp')}:</strong> {tr.response}</div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
