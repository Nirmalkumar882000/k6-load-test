import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
} from 'lucide-react';

const TEST_TYPES = [
  { id: 'smoke', label: 'Smoke Test (1-5 VUs)' },
  { id: 'load', label: 'Load Test (Gradual)' },
  { id: 'tiered', label: 'Tiered Test (100-1000 VUs)' },
  { id: 'stress', label: 'Stress Test (Max Limit)' },
  { id: 'spike', label: 'Spike Test (Surge & Recovery)' },
  { id: 'endurance', label: 'Soak / Endurance Test' },
  { id: 'simultaneous', label: 'Simultaneous Login Burst' },
];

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

export function ApiRunnerPage({ running, logs, onRunTest, onStopTest }) {
  const { t } = useTranslation();
  const [channel, setChannel] = useState('website');
  const [runnerMode, setRunnerMode] = useState('dynamic-single'); // 'dynamic-single' | 'dynamic-flow'
  const [scenarioName, setScenarioName] = useState('Dynamic Multi-Step Flow');

  const [method, setMethod] = useState('POST');
  const [url, setUrl] = useState('');
  const [authMode, setAuthMode] = useState('none');
  const [bearerToken, setBearerToken] = useState('');
  const [cookieHeader, setCookieHeader] = useState('');
  const [expectedStatusStr, setExpectedStatusStr] = useState('200,201');
  const [headersJson, setHeadersJson] = useState('{\n  "Content-Type": "application/json"\n}');
  const [payloadJson, setPayloadJson] = useState('{\n  "email": "{{csv.email}}",\n  "password": "{{csv.password}}"\n}');

  const [steps, setSteps] = useState([
    {
      name: 'Step 1: Auth / Login',
      method: 'POST',
      url: '',
      headersText: '{\n  "Content-Type": "application/json"\n}',
      payloadText: '{\n  "email": "{{csv.email}}",\n  "password": "{{csv.password}}"\n}',
      extractVarsText: '{\n  "authToken": "accessToken"\n}',
      bearerToken: '',
      expectedStatus: '200,201',
      authRequired: false,
    },
    {
      name: 'Step 2: Protected Request',
      method: 'GET',
      url: '',
      headersText: '{\n  "Accept": "application/json"\n}',
      payloadText: '',
      extractVarsText: '{}',
      bearerToken: '{{authToken}}',
      expectedStatus: '200',
      authRequired: true,
    },
  ]);

  const [testType, setTestType] = useState('smoke');
  const [executionMode, setExecutionMode] = useState('once');
  const [vus, setVus] = useState(10);
  const [duration, setDuration] = useState('15s');
  const [iterationsPerVu, setIterationsPerVu] = useState(1);

  const [targetRps, setTargetRps] = useState('50');
  const [targetVUs, setTargetVUs] = useState('10');
  const [expectedAvgMs, setExpectedAvgMs] = useState('500');
  const [expectedP95Ms, setExpectedP95Ms] = useState('1000');

  const [terminalTab, setTerminalTab] = useState('console'); // 'console' | 'trace'
  const [copiedLogs, setCopiedLogs] = useState(false);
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

  const parsedTraces = visibleLogs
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
    .filter(Boolean);

  const applyQuickPreset = (preset) => {
    if (preset === 'quick-1') {
      setTestType('smoke');
      setExecutionMode('once');
      setVus(1);
    } else if (preset === 'burst-10') {
      setTestType('simultaneous');
      setExecutionMode('per-vu');
      setVus(10);
      setIterationsPerVu(1);
    } else if (preset === 'sim-100') {
      setTestType('simultaneous');
      setExecutionMode('per-vu');
      setVus(100);
      setIterationsPerVu(1);
    } else if (preset === 'scale-1000') {
      setTestType('tiered');
      setExecutionMode('loop');
      setVus(1000);
      setDuration('10m');
    }
  };

  const formatJsonField = (text, setter) => {
    try {
      setter(JSON.stringify(JSON.parse(text), null, 2));
    } catch (_) {}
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

  const parseStatuses = (str) =>
    String(str || '200,201')
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n));

  const handleStart = (e) => {
    e.preventDefault();
    const env = channel === 'mobile' ? 'logistic' : 'local';

    try {
      let dynamicSteps = [];
      if (runnerMode === 'dynamic-single') {
        if (!url.trim()) {
          alert('Please enter a Target URL / Endpoint before starting the test.');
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
            authRequired: authMode === 'bearer' || authMode === 'cookie',
            authMode: authMode === 'cookie' && cookieHeader.trim() ? 'cookie-manual' : authMode,
            bearerToken: authMode === 'bearer' ? bearerToken.trim() : null,
            cookieHeader: authMode === 'cookie' ? cookieHeader.trim() : null,
            expectedStatus: parseStatuses(expectedStatusStr),
          },
        ];
      } else {
        if (steps.some((st) => !String(st.url || '').trim())) {
          alert('Please enter an Endpoint URL for every step in Multi-Step Flow.');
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
          authRequired: Boolean(st.authRequired || st.bearerToken),
          bearerToken: st.bearerToken || null,
          expectedStatus: parseStatuses(st.expectedStatus),
        }));
      }

      onRunTest({
        channel,
        env,
        testType,
        executionMode,
        vus: Number(vus),
        duration,
        iterationsPerVu: Number(iterationsPerVu),
        targetRps: targetRps ? Number(targetRps) : null,
        targetVUs: targetVUs ? Number(targetVUs) : null,
        trace: true,
        dynamicSpec: {
          id: 'dynamic',
          name: runnerMode === 'dynamic-flow' ? scenarioName : `${method} ${url}`,
          channel,
          env,
          testType,
          thresholds: {
            p95: Number(expectedP95Ms) || 1000,
            p99: 2000,
            errorRate: 1,
          },
          execution: { vus: Number(vus), duration },
          steps: dynamicSteps,
        },
      });
    } catch (err) {
      alert(`Invalid JSON in Headers, Payload, or Extract Vars: ${err.message}`);
    }
  };

  const updateStep = (idx, field, val) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: val } : s)));
  };

  return (
    <div className="space-y-6">
      <div className="glass-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <Sparkles className="w-4 h-4 text-indigo-500" /> {t('runner.quickPresets')}
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'quick-1', label: t('runner.preset1') },
            { id: 'burst-10', label: t('runner.preset10') },
            { id: 'sim-100', label: t('runner.preset100') },
            { id: 'scale-1000', label: t('runner.preset1000') },
          ].map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => applyQuickPreset(p.id)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-900/50 hover:text-indigo-700 dark:hover:text-indigo-300 border border-slate-200 dark:border-indigo-500/20 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleStart} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-indigo-500" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('runner.builderTitle')}</h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                {[
                  { id: 'dynamic-single', label: t('runner.dynamicUrl') },
                  { id: 'dynamic-flow', label: t('runner.multiStepFlow') },
                ].map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() => setRunnerMode(m.id)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                      runnerMode === m.id ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="flex rounded-lg bg-slate-100 p-1">
                {['website', 'mobile'].map((ch) => (
                  <button
                    type="button"
                    key={ch}
                    onClick={() => handleChannelChange(ch)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold uppercase transition ${
                      channel === ch ? 'bg-blue-600 text-white shadow' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {runnerMode !== 'dynamic-flow' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">HTTP Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
                  >
                    {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Authentication</label>
                  <select
                    value={authMode}
                    onChange={(e) => setAuthMode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="none">None (Public / Login)</option>
                    <option value="bearer">Bearer JWT Token</option>
                    <option value="cookie">Cookie Session</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Expected Status</label>
                  <input
                    type="text"
                    value={expectedStatusStr}
                    onChange={(e) => setExpectedStatusStr(e.target.value)}
                    placeholder="200,201"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Target URL / Endpoint</label>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://api.example.com/api/users"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              {authMode === 'bearer' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Bearer Token (sent as <code className="text-blue-600">Authorization: Bearer &lt;token&gt;</code>)
                  </label>
                  <input
                    type="password"
                    value={bearerToken}
                    onChange={(e) => setBearerToken(e.target.value)}
                    placeholder="Paste JWT token (with or without 'Bearer ' prefix)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Sent as <code>Authorization: Bearer &lt;token&gt;</code> (duplicate &quot;Bearer &quot; prefix is automatically stripped).
                  </p>
                </div>
              )}

              {authMode === 'cookie' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Cookie Token / Session String (sent as <code className="text-blue-600">Cookie: ...</code> header)
                  </label>
                  <input
                    type="password"
                    value={cookieHeader}
                    onChange={(e) => setCookieHeader(e.target.value)}
                    placeholder="e.g. va_access=eyJ...; va_refresh=eyJ... (or leave empty to auto-login)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Tip: Paste cookies from browser DevTools (Application &rarr; Cookies) as <code>name=value; name2=value2</code>, or use <strong>Multi-Step Flow</strong> to login first and auto-capture cookies.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600">Headers (JSON)</label>
                    <button type="button" onClick={() => formatJsonField(headersJson, setHeadersJson)} className="text-[11px] text-blue-600 hover:underline">Format</button>
                  </div>
                  <textarea
                    rows={4}
                    value={headersJson}
                    onChange={(e) => setHeadersJson(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-600">
                      Payload (JSON — <code className="text-blue-600">{'{{vu}}'}</code>, <code className="text-blue-600">{'{{csv.email}}'}</code>)
                    </label>
                    <button type="button" onClick={() => formatJsonField(payloadJson, setPayloadJson)} className="text-[11px] text-blue-600 hover:underline">Format</button>
                  </div>
                  <textarea
                    rows={4}
                    value={payloadJson}
                    onChange={(e) => setPayloadJson(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            </>
          ) : (
            /* Multi-Step Dynamic Scenario Flow */
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex-1 min-w-[220px]">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Scenario Name
                  </label>
                  <input
                    type="text"
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                    placeholder="e.g. Login & Fetch Dashboard Flow"
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white px-3.5 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSteps((prev) => [...prev, createEmptyStep(prev.length + 1)])}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm shadow-indigo-500/20 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add Step
                </button>
              </div>

              <div className="space-y-3">
                {steps.map((st, idx) => {
                  const isBodyless = st.method === 'GET' || st.method === 'DELETE';
                  return (
                    <div key={idx} className="relative">
                      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#0E1528]/90 p-4 space-y-3.5 shadow-sm">
                        {/* Step Header Row */}
                        <div className="flex flex-wrap items-center gap-2.5 pb-2.5 border-b border-slate-200/80 dark:border-white/10">
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold shrink-0">
                            {idx + 1}
                          </span>
                          <div className="flex-1 min-w-[160px]">
                            <input
                              type="text"
                              value={st.name}
                              onChange={(e) => updateStep(idx, 'name', e.target.value)}
                              placeholder={`Step ${idx + 1} Name`}
                              className="w-full font-semibold text-sm bg-transparent text-slate-900 dark:text-white border border-transparent hover:border-slate-300 dark:hover:border-white/15 focus:border-indigo-500 focus:bg-white dark:focus:bg-[#0B1020] rounded-lg px-2 py-1 focus:outline-none transition"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={st.method}
                              onChange={(e) => updateStep(idx, 'method', e.target.value)}
                              className="text-xs font-bold bg-white dark:bg-[#0B1020] text-indigo-600 dark:text-indigo-300 border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                                <option key={m} value={m} className="bg-white dark:bg-[#0B1020] text-slate-900 dark:text-white">{m}</option>
                              ))}
                            </select>
                            <div className="flex items-center gap-1.5 bg-white dark:bg-[#0B1020] border border-slate-300 dark:border-white/15 rounded-lg px-2.5 py-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Status</span>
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
                                title="Remove Step"
                                onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* URL + Bearer Token Row */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              Endpoint URL <span className="font-normal text-slate-400 dark:text-slate-500">(supports &#123;&#123;userId&#125;&#125;, &#123;&#123;vu&#125;&#125;)</span>
                            </label>
                            <input
                              type="text"
                              value={st.url}
                              onChange={(e) => updateStep(idx, 'url', e.target.value)}
                              placeholder="https://api.example.com/v1/resource"
                              className="w-full text-xs font-mono bg-white dark:bg-[#0B1020] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                              Bearer Token <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
                            </label>
                            <input
                              type="text"
                              value={st.bearerToken}
                              onChange={(e) => updateStep(idx, 'bearerToken', e.target.value)}
                              placeholder="{{authToken}} or paste JWT"
                              className="w-full text-xs font-mono bg-white dark:bg-[#0B1020] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                        </div>

                        {/* Payload & Variable Extraction Row */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                Request Payload (JSON)
                              </label>
                              {isBodyless && (
                                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                  Skipped for {st.method}
                                </span>
                              )}
                            </div>
                            <textarea
                              rows={4}
                              disabled={isBodyless}
                              value={isBodyless ? '' : st.payloadText}
                              onChange={(e) => updateStep(idx, 'payloadText', e.target.value)}
                              placeholder={isBodyless ? `${st.method} requests do not send a JSON body` : '{\n  "email": "{{csv.email}}",\n  "password": "{{csv.password}}"\n}'}
                              className={`w-full text-xs font-mono rounded-xl px-3 py-2 border focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed ${
                                isBodyless
                                  ? 'bg-slate-100 dark:bg-[#0B1020]/40 text-slate-400 dark:text-slate-600 border-slate-200 dark:border-white/5 cursor-not-allowed'
                                  : 'bg-white dark:bg-[#0B1020] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border-slate-300 dark:border-white/10'
                              }`}
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                Extract Variables for Next Steps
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
                              className="w-full text-xs font-mono bg-white dark:bg-[#0B1020] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
                            />
                          </div>
                        </div>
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
          <h2 className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200/70 dark:border-slate-800 pb-3">{t('runner.loadScenarioTitle')}</h2>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.testScenario')}</label>
            <select
              value={testType}
              onChange={(e) => setTestType(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm font-medium"
            >
              <option value="smoke">{t('runner.typeSmoke')}</option>
              <option value="load">{t('runner.typeLoad')}</option>
              <option value="tiered">{t('runner.typeTiered')}</option>
              <option value="stress">{t('runner.typeStress')}</option>
              <option value="spike">{t('runner.typeSpike')}</option>
              <option value="endurance">{t('runner.typeEndurance')}</option>
              <option value="simultaneous">{t('runner.typeSimultaneous')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.executionMode')}</label>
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
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.virtualUsers')}</label>
              <input
                type="number"
                min={1}
                max={1200}
                value={vus}
                onChange={(e) => setVus(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {executionMode === 'per-vu' ? t('runner.itersPerVu') : t('runner.duration')}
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
                <input
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="30s"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.targetRps')}</label>
              <input type="number" value={targetRps} onChange={(e) => setTargetRps(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.targetVus')}</label>
              <input type="number" value={targetVUs} onChange={(e) => setTargetVUs(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.maxAvg')}</label>
              <input type="number" value={expectedAvgMs} onChange={(e) => setExpectedAvgMs(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('runner.maxP95')}</label>
              <input type="number" value={expectedP95Ms} onChange={(e) => setExpectedP95Ms(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
          </div>

          {Number(vus) > 100 && (
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 p-2.5 text-xs text-amber-800 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{t('runner.highLoadWarning')}</span>
            </div>
          )}

          <div className="pt-2 flex gap-2">
            <button
              type="submit"
              disabled={running}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:from-blue-500 hover:to-purple-500 disabled:opacity-50 shadow-md shadow-indigo-500/25"
            >
              <Play className="w-4 h-4" /> {running ? t('runner.running') : t('runner.startTest')}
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
      </form>

      {/* Unique Interactive Terminal & Live Trace Output */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800/90 shadow-xl overflow-hidden">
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
                className={`px-2.5 py-1 rounded text-[11px] font-semibold transition ${
                  terminalTab === 'console' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t('runner.rawStream', { count: visibleLogs.length })}
              </button>
              <button
                type="button"
                onClick={() => setTerminalTab('trace')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition ${
                  terminalTab === 'trace' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Table className="w-3 h-3" /> {t('runner.traceTable', { count: parsedTraces.length })}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
              onClick={() => setLocalCleared(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-300"
            >
              <Eraser className="w-3 h-3" /> {t('runner.clear')}
            </button>
          </div>
        </div>

        {terminalTab === 'console' ? (
          <div className="h-72 p-4 overflow-y-auto text-xs font-mono leading-relaxed space-y-0.5">
            {visibleLogs.length === 0 ? (
              <div className="text-slate-500">{t('runner.consoleReady')}</div>
            ) : (
              visibleLogs.map((line, i) => {
                const isErr = /error|fail|✗|429|500|502|503/i.test(line);
                const isOk = /\[ok\]|✓|pass|generated|succeeded/i.test(line);
                const colorCls = isErr ? 'text-rose-400' : isOk ? 'text-emerald-400' : 'text-slate-200';
                return (
                  <div key={i} className={`whitespace-pre-wrap break-all ${colorCls}`}>
                    <span className="text-slate-600 select-none mr-2">{String(i + 1).padStart(3, ' ')}│</span>
                    {line}
                  </div>
                );
              })
            )}
            <div ref={logEndRef} />
          </div>
        ) : (
          <div className="h-72 overflow-auto">
            {parsedTraces.length === 0 ? (
              <div className="p-6 text-xs font-mono text-slate-500">{t('runner.noTraces')}</div>
            ) : (
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-slate-900 text-slate-400 sticky top-0">
                  <tr>
                    <th className="px-3 py-2">VU</th>
                    <th className="px-3 py-2">Channel</th>
                    <th className="px-3 py-2">Account / ID</th>
                    <th className="px-3 py-2">Method</th>
                    <th className="px-3 py-2">URL</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Response</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-slate-200">
                  {parsedTraces.map((t, idx) => (
                    <tr key={idx} className="hover:bg-slate-900/60">
                      <td className="px-3 py-2">{t.vu}</td>
                      <td className="px-3 py-2 text-blue-400">{t.channel}</td>
                      <td className="px-3 py-2">{t.account}</td>
                      <td className="px-3 py-2 font-bold">{t.method}</td>
                      <td className="px-3 py-2 text-slate-400">{t.url}</td>
                      <td className={`px-3 py-2 font-bold ${t.status >= 200 && t.status < 300 ? 'text-emerald-400' : 'text-rose-400'}`}>{t.status}</td>
                      <td className="px-3 py-2">{t.durationMs} ms</td>
                      <td className={`px-3 py-2 font-bold ${t.result === 'PASS' ? 'text-emerald-400' : 'text-rose-400'}`}>{t.result}</td>
                      <td className="px-3 py-2 text-slate-300">{t.response}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
