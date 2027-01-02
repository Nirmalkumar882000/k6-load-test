import React, { useEffect, useState } from 'react';
import {
  Server,
  Plus,
  RefreshCw,
  Trash2,
  Power,
  Activity,
  Play,
  Square,
  Copy,
  Check,
  AlertTriangle,
  ShieldCheck,
  Layers,
  Terminal,
  Globe,
} from 'lucide-react';
import FLEETMATE_ENDPOINTS from '../data/fleetmate-endpoints.json';
import fleetmateExamples from '../data/fleetmate-examples.json';

function fleetmateKey(method, rawUrl) {
  const p = String(rawUrl || '')
    .replace(/^https?:\/\/[^/]+/, '')
    .split('?')[0]
    .replace(/:[A-Za-z_]\w*/g, ':p');
  return `${String(method || '').toUpperCase()} ${p}`;
}

export function DistributedTestingPage({ onRunCompleted, onViewReport }) {
  const [workers, setWorkers] = useState([]);
  const [runs, setRuns] = useState([]);
  const [events, setEvents] = useState([]);
  const [activeRun, setActiveRun] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [issuedWorkerCmd, setIssuedWorkerCmd] = useState('');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [editingIpId, setEditingIpId] = useState(null);
  const [editingIpVal, setEditingIpVal] = useState('');

  // Add worker form
  const [workerName, setWorkerName] = useState('vps-worker-1');
  const [publicIp, setPublicIp] = useState('203.0.113.11');
  const [agentUrl, setAgentUrl] = useState('http://203.0.113.11:4100');
  const [maxSupportedVUs, setMaxSupportedVUs] = useState(400);

  // API Runner-compatible Distributed Test Config
  const [channel, setChannel] = useState('mobile');
  const [httpMethod, setHttpMethod] = useState('POST');
  const [targetUrl, setTargetUrl] = useState('https://skanda-fleet-mate-dev.skandavelwebtech.com/api/v1/auth/otp/request');
  const [authMode, setAuthMode] = useState('none');
  const [bearerToken, setBearerToken] = useState('');
  const [expectedStatusStr, setExpectedStatusStr] = useState('200,201');
  const [usePicker, setUsePicker] = useState(false);
  const [endpointSearch, setEndpointSearch] = useState('');
  const [selectedEndpointIndex, setSelectedEndpointIndex] = useState('');
  const [environment, setEnvironment] = useState('logistic');
  const [testScenario, setTestScenario] = useState('load');
  const [rateLimitStrategy, setRateLimitStrategy] = useState('observe');
  const [totalVUs, setTotalVUs] = useState(100);
  const [duration, setDuration] = useState('30s');
  const [maxAvgMs, setMaxAvgMs] = useState(500);
  const [maxP95Ms, setMaxP95Ms] = useState(1000);
  const [maxErrorPct, setMaxErrorPct] = useState(1);
  const [headersText, setHeadersText] = useState('{\n  "Content-Type": "application/json"\n}');
  const [bodyText, setBodyText] = useState('{\n  "channel": "sms",\n  "phone": "{{csv.mobile}}"\n}');
  const [noDuplicate, setNoDuplicate] = useState(true);
  const [selectedWorkerIds, setSelectedWorkerIds] = useState([]);
  const [allocationMode, setAllocationMode] = useState('equal'); // 'equal' | 'capacity' | 'custom'
  const [customAllocations, setCustomAllocations] = useState({});

  const exampleForUrl = targetUrl.trim() ? fleetmateExamples[fleetmateKey(httpMethod, targetUrl)] || null : null;
  const endpointSearchTerm = endpointSearch.trim().toLowerCase();
  const filteredEndpoints = FLEETMATE_ENDPOINTS.map((item, idx) => ({ item, idx })).filter(
    ({ item }) => !endpointSearchTerm || `${item.module} ${item.method} ${item.url}`.toLowerCase().includes(endpointSearchTerm)
  );
  const endpointGroups = filteredEndpoints.reduce((acc, entry) => {
    (acc[entry.item.module] ||= []).push(entry);
    return acc;
  }, {});

  const handleEndpointPick = (value) => {
    setSelectedEndpointIndex(value);
    const item = FLEETMATE_ENDPOINTS[Number(value)];
    if (!item) return;
    setHttpMethod(item.method);
    setTargetUrl(item.url);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [wRes, rRes] = await Promise.all([
        fetch('/api/distributed/workers'),
        fetch('/api/distributed/runs'),
      ]);
      const wData = await wRes.json();
      const rData = await rRes.json();
      if (!wRes.ok) throw new Error(wData.error || 'Failed to load workers');
      if (!rRes.ok) throw new Error(rData.error || 'Failed to load distributed runs');
      const wList = wData.workers || [];
      setWorkers(wList);
      setRuns(rData.runs || []);
      setEvents(rData.events || []);
      if (rData.runs && rData.runs.length > 0) {
        setActiveRun((prev) => {
          if (!prev) return rData.runs[0];
          return rData.runs.find((x) => x.runId === prev.runId) || rData.runs[0];
        });
      }
      setSelectedWorkerIds((prev) => {
        if (prev.length > 0) return prev;
        return wList.filter((w) => w.enabled && w.status === 'ONLINE').map((w) => w.workerId);
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const es = new EventSource('/api/distributed/stream');
    es.addEventListener('run_update', (e) => {
      try {
        const updated = JSON.parse(e.data);
        setActiveRun(updated);
        setRuns((prev) => {
          const idx = prev.findIndex((r) => r.runId === updated.runId);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = updated;
            return next;
          }
          return [updated, ...prev];
        });
        if (['COMPLETED', 'PARTIAL_FAILURE', 'STOPPED'].includes(updated.status) && onRunCompleted) {
          onRunCompleted(updated.runId);
        }
      } catch (_) {}
    });
    const poll = setInterval(loadAll, 8000);
    return () => {
      es.close();
      clearInterval(poll);
    };
  }, []);

  const handleAddWorker = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await fetch('/api/distributed/workers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workerName,
          publicIp,
          agentUrl,
          maxSupportedVUs: Number(maxSupportedVUs) || 500,
          enabled: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add worker');
      const w = data.worker;
      if (w.issuedToken) {
        const portMatch = String(w.agentUrl || '').match(/:(\d+)/);
        const port = portMatch ? portMatch[1] : '4100';
        const orch = window.location.origin.replace(':5173', ':4000');
        setIssuedWorkerCmd(
          `node load-testing/distributed/worker-agent.js --port ${port} --orchestrator ${orch} --id ${w.workerId} --name "${w.workerName}" --public-ip ${w.publicIp} --agent-url ${w.agentUrl} --token ${w.issuedToken} --max-vus ${w.maxSupportedVUs}`
        );
      }
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSaveIp = async (workerId) => {
    if (!editingIpVal.trim()) return;
    await fetch(`/api/distributed/workers/${encodeURIComponent(workerId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publicIp: editingIpVal.trim() }),
    });
    setEditingIpId(null);
    loadAll();
  };

  const handleToggleWorker = async (w) => {
    await fetch(`/api/distributed/workers/${encodeURIComponent(w.workerId)}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !w.enabled }),
    });
    loadAll();
  };

  const handleHealthCheck = async (w) => {
    setError('');
    try {
      const res = await fetch(`/api/distributed/workers/${encodeURIComponent(w.workerId)}/health`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Health check failed');
      await loadAll();
    } catch (err) {
      setError(err.message);
      await loadAll();
    }
  };

  const handleRemoveWorker = async (w) => {
    if (!window.confirm(`Remove worker "${w.workerName}" (${w.publicIp})?`)) return;
    await fetch(`/api/distributed/workers/${encodeURIComponent(w.workerId)}`, { method: 'DELETE' });
    loadAll();
  };

  const handleStartLocalWorkers = async () => {
    setError('');
    try {
      const res = await fetch('/api/distributed/workers/start-local', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start local workers');
      setTimeout(loadAll, 1500);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStartDistributed = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const headers = headersText.trim() ? JSON.parse(headersText) : {};
      const body = httpMethod !== 'GET' && httpMethod !== 'DELETE' && bodyText.trim() ? JSON.parse(bodyText) : null;
      const expectedStatus = expectedStatusStr
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !Number.isNaN(n));
      const res = await fetch('/api/distributed/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel,
          targetUrl,
          httpMethod,
          environment,
          testScenario,
          rateLimitStrategy,
          totalVUs: Number(totalVUs),
          duration,
          maxAvgMs: Number(maxAvgMs),
          maxP95Ms: Number(maxP95Ms),
          maxErrorPct: Number(maxErrorPct),
          expectedStatus: expectedStatus.length ? expectedStatus : [200, 201],
          headers,
          body,
          bearerToken: authMode === 'bearer' ? bearerToken.trim() : null,
          noDuplicate,
          workerIds: selectedWorkerIds,
          allocationMode,
          customAllocations: allocationMode === 'custom' ? customAllocations : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to start distributed run');
      setActiveRun(data.run);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStopRun = async (runId) => {
    await fetch(`/api/distributed/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' });
    loadAll();
  };

  const onlineWorkers = workers.filter((w) => w.status === 'ONLINE');
  const uniqueOnlineEgress = new Set(onlineWorkers.map((w) => w.verifiedEgressIp || w.publicIp).filter(Boolean));
  const sharedNatWarning = onlineWorkers.length > 1 && uniqueOnlineEgress.size === 1;
  const agg = activeRun?.summary || null;
  const workerStates = activeRun?.workerStates ? Object.values(activeRun.workerStates) : [];

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {workers.length > 0 && onlineWorkers.length === 0 && (
        <div className="glass-card rounded-2xl p-4 border border-indigo-400/30 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
            <Terminal className="w-4 h-4 text-indigo-500 shrink-0" />
            <span>
              <strong>{workers.length} workers</strong> are offline. Start local workers with <strong>Start 10 Local Workers</strong> or deploy <code>worker-agent.js</code> on Linux VPS machines for distinct public egress IPs.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleStartLocalWorkers} className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white">
              Start 10 Local Workers
            </button>
            <button type="button" onClick={loadAll} className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white">
              Refresh Status
            </button>
          </div>
        </div>
      )}

      {sharedNatWarning && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <Globe className="w-4 h-4 shrink-0" />
          <span>
            <strong>Shared Egress IP Detected:</strong> {onlineWorkers.length} online workers share verified egress IP{' '}
            <code className="font-mono font-bold">{[...uniqueOnlineEgress][0]}</code> (NAT / single host). Deploy{' '}
            <code>worker-agent.js</code> on separate VPS machines for true multi-IP load generation.
          </span>
        </div>
      )}

      {/* 1. Worker Registration & Multi-IP Fleet */}
      <div className="glass-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="w-5 h-5 text-indigo-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Load Generator Workers ({onlineWorkers.length}/{workers.length} Online • {uniqueOnlineEgress.size} Verified Egress IP{uniqueOnlineEgress.size === 1 ? '' : 's'})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleStartLocalWorkers} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white">
              <Play className="w-3.5 h-3.5" /> Start 10 Local Workers
            </button>
            <button type="button" onClick={loadAll} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>

        <form onSubmit={handleAddWorker} className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <input type="text" value={workerName} onChange={(e) => setWorkerName(e.target.value)} placeholder="Worker Name" className="rounded-lg border px-3 py-2 text-xs" required />
          <input type="text" value={publicIp} onChange={(e) => setPublicIp(e.target.value)} placeholder="Public IP (e.g. 203.0.113.11)" className="rounded-lg border px-3 py-2 text-xs font-mono" required />
          <input type="text" value={agentUrl} onChange={(e) => setAgentUrl(e.target.value)} placeholder="Agent URL (http://ip:4100)" className="rounded-lg border px-3 py-2 text-xs font-mono" required />
          <input type="number" min={1} value={maxSupportedVUs} onChange={(e) => setMaxSupportedVUs(e.target.value)} placeholder="Max VUs" className="rounded-lg border px-3 py-2 text-xs" required />
          <button type="submit" className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white">
            <Plus className="w-4 h-4" /> Register Worker
          </button>
        </form>

        {issuedWorkerCmd && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" /> Run this command on your VPS / worker machine (token shown once):
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(issuedWorkerCmd);
                  setCopiedCmd(true);
                  setTimeout(() => setCopiedCmd(false), 1500);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
              >
                {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedCmd ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-950 text-emerald-300 p-2 font-mono text-[11px]">{issuedWorkerCmd}</pre>
          </div>
        )}

        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3">Use</th>
                <th className="py-2 pr-3">Worker</th>
                <th className="py-2 pr-3">Configured IP</th>
                <th className="py-2 pr-3">Verified Egress IP</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">CPU / RAM</th>
                <th className="py-2 pr-3">Max VUs</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {workers.map((w) => {
                const checked = selectedWorkerIds.includes(w.workerId);
                return (
                  <tr key={w.workerId} className="border-t border-slate-200/70 dark:border-slate-800/80">
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!w.enabled}
                        onChange={(e) => {
                          setSelectedWorkerIds((prev) =>
                            e.target.checked ? [...prev, w.workerId] : prev.filter((id) => id !== w.workerId)
                          );
                        }}
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{w.workerName}</div>
                      <div className="text-[10px] font-mono text-slate-500">{w.agentUrl}</div>
                    </td>
                    <td className="py-2 pr-3 font-mono">
                      {editingIpId === w.workerId ? (
                        <div className="flex items-center gap-1">
                          <input type="text" value={editingIpVal} onChange={(e) => setEditingIpVal(e.target.value)} className="w-28 rounded border px-1.5 py-0.5 text-xs font-mono" />
                          <button type="button" onClick={() => handleSaveIp(w.workerId)} className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">Save</button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIpId(w.workerId);
                            setEditingIpVal(w.publicIp);
                          }}
                          className="text-indigo-600 dark:text-indigo-300 hover:underline"
                          title="Click to edit worker Public IP"
                        >
                          {w.publicIp}
                        </button>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono text-emerald-600 dark:text-emerald-300">
                      {w.verifiedEgressIp || <span className="text-slate-400">Pending heartbeat</span>}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          w.status === 'ONLINE'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : w.status === 'BUSY'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {w.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-300">{w.cpuUsage || 0}% / {w.ramUsage || 0}%</td>
                    <td className="py-2 pr-3">
                      {allocationMode === 'custom' && checked ? (
                        <input
                          type="number"
                          min={0}
                          max={w.maxSupportedVUs}
                          value={customAllocations[w.workerId] ?? Math.floor(totalVUs / Math.max(1, selectedWorkerIds.length))}
                          onChange={(e) => setCustomAllocations((p) => ({ ...p, [w.workerId]: e.target.value }))}
                          className="w-20 rounded border px-2 py-1 text-xs"
                        />
                      ) : (
                        w.maxSupportedVUs
                      )}
                    </td>
                    <td className="py-2 text-right space-x-1">
                      <button type="button" onClick={() => handleHealthCheck(w)} className="rounded px-2 py-1 text-[11px] font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-300">
                        <Activity className="w-3 h-3 inline mr-1" />Check
                      </button>
                      <button type="button" onClick={() => handleToggleWorker(w)} className="rounded px-2 py-1 text-[11px] font-semibold bg-slate-500/10 text-slate-700 dark:text-slate-300">
                        <Power className="w-3 h-3 inline mr-1" />{w.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button type="button" onClick={() => handleRemoveWorker(w)} className="rounded px-2 py-1 text-[11px] font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-300">
                        <Trash2 className="w-3 h-3 inline" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. API Runner-Style Distributed Builder + Load Scenario & Workers */}
      <form onSubmit={handleStartDistributed} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-indigo-500" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Dynamic API &amp; Distributed Builder</h2>
            </div>
            <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {['website', 'mobile'].map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold uppercase ${
                    channel === ch ? 'bg-indigo-600 text-white shadow' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">HTTP Method</label>
              <select value={httpMethod} onChange={(e) => setHttpMethod(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm font-semibold">
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Authentication</label>
              <select value={authMode} onChange={(e) => setAuthMode(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm">
                <option value="none">None (Public / Login)</option>
                <option value="bearer">Bearer JWT Token</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Expected Status</label>
              <input type="text" value={expectedStatusStr} onChange={(e) => setExpectedStatusStr(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm font-mono" />
            </div>
          </div>

          {authMode === 'bearer' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Bearer JWT Token</label>
              <input type="password" value={bearerToken} onChange={(e) => setBearerToken(e.target.value)} placeholder="Paste JWT token" className="w-full rounded-lg border px-3 py-2 text-sm font-mono" />
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Target URL / Endpoint</label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input type="checkbox" className="h-4 w-4" checked={usePicker} onChange={(e) => setUsePicker(e.target.checked)} />
                Pick from FleetMate list
              </label>
            </div>
            {usePicker && (
              <div className="mb-2 space-y-2">
                <input
                  type="text"
                  value={endpointSearch}
                  onChange={(e) => setEndpointSearch(e.target.value)}
                  placeholder="Search endpoints (e.g. auth, vehicle, trip)..."
                  className="w-full rounded-lg border px-3 py-1.5 text-xs"
                />
                <select value={selectedEndpointIndex} onChange={(e) => handleEndpointPick(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-xs font-mono">
                  <option value="">— Choose FleetMate endpoint ({filteredEndpoints.length}) —</option>
                  {Object.entries(endpointGroups).map(([mod, entries]) => (
                    <optgroup key={mod} label={mod}>
                      {entries.map(({ item, idx }) => (
                        <option key={idx} value={String(idx)}>[{item.method}] {item.url}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            )}
            <input type="text" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm font-mono" required />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Headers (JSON)</label>
              <textarea rows={4} value={headersText} onChange={(e) => setHeadersText(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-xs font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Payload (JSON — <code>{'{{csv.mobile}}'}</code>, <code>{'{{csv.email}}'}</code>)
              </label>
              <textarea rows={4} value={bodyText} onChange={(e) => setBodyText(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-xs font-mono" />
            </div>
          </div>

          {exampleForUrl && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Example</span>
                {exampleForUrl.payload !== null && (
                  <button type="button" onClick={() => setBodyText(JSON.stringify(exampleForUrl.payload, null, 2))} className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                    Use example
                  </button>
                )}
              </div>
              <pre className="w-full max-h-40 overflow-auto rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B1020] px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre">
                {exampleForUrl.payload === null ? 'This endpoint takes no request body.' : JSON.stringify(exampleForUrl.payload, null, 2)}
              </pre>
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200/70 dark:border-slate-800 pb-3">
            Load Scenario &amp; Workers
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Test Scenario</label>
              <select value={testScenario} onChange={(e) => setTestScenario(e.target.value)} className="w-full rounded-lg border px-2.5 py-2 text-xs font-semibold">
                <option value="smoke">Smoke Test</option>
                <option value="load">Load Test</option>
                <option value="tiered">Tiered Test</option>
                <option value="stress">Stress Test</option>
                <option value="spike">Spike Test</option>
                <option value="endurance">Soak Test</option>
                <option value="simultaneous">Simultaneous</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Environment</label>
              <select value={environment} onChange={(e) => setEnvironment(e.target.value)} className="w-full rounded-lg border px-2.5 py-2 text-xs">
                <option value="logistic">logistic</option>
                <option value="local">local</option>
                <option value="dev">dev</option>
                <option value="uat">uat</option>
                <option value="staging">staging</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Total VUs</label>
              <input type="number" min={1} value={totalVUs} onChange={(e) => setTotalVUs(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {[10, 100, 500, 1000].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setTotalVUs(v)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      Number(totalVUs) === v ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">Duration</label>
              <input type="text" value={duration} onChange={(e) => setDuration(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {['15s', '30s', '1m', '5m'].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDuration(d)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      String(duration).trim() === d ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Max Avg (ms)</label>
              <input type="number" value={maxAvgMs} onChange={(e) => setMaxAvgMs(e.target.value)} className="w-full rounded-lg border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Max P95 (ms)</label>
              <input type="number" value={maxP95Ms} onChange={(e) => setMaxP95Ms(e.target.value)} className="w-full rounded-lg border px-2 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Max Err (%)</label>
              <input type="number" step="0.1" value={maxErrorPct} onChange={(e) => setMaxErrorPct(e.target.value)} className="w-full rounded-lg border px-2 py-1.5 text-xs" />
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs">
            <label className="block font-semibold text-slate-600 dark:text-slate-300">Rate-Limit Execution Strategy</label>
            <select value={rateLimitStrategy} onChange={(e) => setRateLimitStrategy(e.target.value)} className="w-full rounded-lg border px-2.5 py-2 text-xs">
              <option value="observe">2. Observe Rate Limits (Detect Only)</option>
              <option value="respect">1. Respect Server Rate Limits (Queue + Retry)</option>
              <option value="stress">3. Intentional Rate-Limit Stress Testing</option>
            </select>
            <div className="flex items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={noDuplicate} onChange={(e) => setNoDuplicate(e.target.checked)} />
                Unique CSV per Worker
              </label>
              <select value={allocationMode} onChange={(e) => setAllocationMode(e.target.value)} className="rounded-lg border px-2 py-1 text-xs">
                <option value="equal">Equal VU Split</option>
                <option value="capacity">Capacity-Based Split</option>
                <option value="custom">Custom VU Split</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex flex-col gap-2">
            <button
              type="submit"
              disabled={activeRun?.status === 'RUNNING' || activeRun?.status === 'PREPARING'}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2.5 text-sm font-semibold text-white hover:from-blue-500 hover:to-purple-500 disabled:opacity-50"
            >
              <Play className="w-4 h-4" /> Synchronized Start ({totalVUs} VUs / {selectedWorkerIds.length} Workers)
            </button>
            {activeRun && ['RUNNING', 'PREPARING'].includes(activeRun.status) && (
              <button
                type="button"
                onClick={() => handleStopRun(activeRun.runId)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                <Square className="w-4 h-4" /> Stop All Workers
              </button>
            )}
          </div>
        </div>
      </form>

      {/* 3. Real-Time Multi-IP Dashboard */}
      {activeRun && (
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Live Distributed Execution: {activeRun.runId}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Status: <strong>{activeRun.status}</strong> • Coordinated Start: {activeRun.coordinatedStartAt || 'Pending'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {['COMPLETED', 'PARTIAL_FAILURE', 'STOPPED'].includes(activeRun.status) && onViewReport && (
                <button
                  type="button"
                  onClick={() => onViewReport(activeRun.runId)}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white"
                >
                  View Full SLA Report &rarr;
                </button>
              )}
              {runs.length > 1 && (
                <select
                  value={activeRun.runId}
                  onChange={(e) => setActiveRun(runs.find((r) => r.runId === e.target.value) || activeRun)}
                  className="rounded-lg border px-2.5 py-1.5 text-xs"
                >
                  {runs.map((r) => (
                    <option key={r.runId} value={r.runId}>{r.runId} ({r.status})</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {agg && (
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">Workers (Act/Fail/Tot)</div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{agg.activeWorkers} / {agg.failedWorkers} / {agg.totalWorkers}</div>
                <div className="text-[10px] text-indigo-500 font-semibold">{agg.uniqueVerifiedIps} Unique Egress IP(s)</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">VUs (Active / Conf)</div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{agg.actualActiveVUs} / {agg.configuredVUs}</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">Requests (Pass / Fail)</div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{agg.totalRequests} ({agg.successfulRequests}/{agg.failedRequests})</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">429 / 500 / 502 / 503 / 504</div>
                <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                  {agg.http429} / {agg.http500} / {agg.http502 || 0} / {agg.http503} / {agg.http504 || 0}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">Global Avg / P95 / P99</div>
                <div className="text-base font-bold text-slate-900 dark:text-white">{agg.avgMs} / {agg.p95Ms} / {agg.p99Ms} ms</div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-500">Aggregate RPS</div>
                <div className="text-base font-bold text-indigo-600 dark:text-indigo-400">{agg.rps} RPS</div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Worker</th>
                  <th className="py-2 pr-3">Verified Egress IP</th>
                  <th className="py-2 pr-3">VUs / Segment</th>
                  <th className="py-2 pr-3">CSV Slice</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Reqs (Pass/Fail)</th>
                  <th className="py-2 pr-3">429 / 5xx</th>
                  <th className="py-2 pr-3">Avg / P95</th>
                  <th className="py-2 pr-3">RPS</th>
                  <th className="py-2">CPU / RAM</th>
                </tr>
              </thead>
              <tbody>
                {workerStates.map((ws) => (
                  <tr key={ws.workerId} className="border-t border-slate-200/70 dark:border-slate-800/80">
                    <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">{ws.workerName}</td>
                    <td className="py-2 pr-3 font-mono text-indigo-600 dark:text-indigo-300">{ws.verifiedEgressIp || ws.publicIp}</td>
                    <td className="py-2 pr-3">{ws.activeVUs} / {ws.assignedVUs} <span className="text-[10px] text-slate-400">({ws.segmentSpec})</span></td>
                    <td className="py-2 pr-3 font-mono">{ws.csvStartRow}–{ws.csvEndRow} ({ws.csvRowCount})</td>
                    <td className="py-2 pr-3 font-bold">{ws.status}</td>
                    <td className="py-2 pr-3">{ws.totalRequests} ({ws.successfulRequests}/{ws.failedRequests})</td>
                    <td className="py-2 pr-3 text-rose-600 dark:text-rose-400">{ws.http429} / {(ws.http500 || 0) + (ws.http502 || 0) + (ws.http503 || 0) + (ws.http504 || 0)}</td>
                    <td className="py-2 pr-3">{ws.avgMs} / {ws.p95Ms} ms</td>
                    <td className="py-2 pr-3 font-semibold">{ws.rps}</td>
                    <td className="py-2 font-mono">{ws.cpuUsage}% / {ws.ramUsage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {events.length > 0 && (
            <div className="rounded-xl bg-slate-950 text-slate-300 p-3 max-h-40 overflow-y-auto font-mono text-[11px] space-y-1">
              {events.slice(0, 15).map((ev) => (
                <div key={ev.id}>
                  <span className="text-slate-500">[{ev.createdAt}]</span>{' '}
                  <span className={ev.severity === 'ERROR' ? 'text-rose-400' : ev.severity === 'WARN' ? 'text-amber-300' : 'text-emerald-400'}>
                    {ev.eventType}
                  </span>{' '}
                  {ev.message}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
