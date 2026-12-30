import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Shield,
  RefreshCw,
  Sliders,
  Activity,
  Clock,
  AlertTriangle,
  Trash2,
  RotateCcw,
  Plus,
  CheckCircle2,
  Gauge,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge.jsx';

const EMPTY_FORM = {
  url: '',
  method: 'POST',
  mode: 'hybrid',
  protectionEnabled: true,
  maxRequests: '',
  windowSec: 60,
  burstLimit: '',
  scope: 'unknown',
  safetyMarginPct: 10,
  maxRetries: 2,
};

export function RateLimitManagerPage() {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [probingKey, setProbingKey] = useState('');
  const [toast, setToast] = useState(null);

  const showToast = (type, msg) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchLive = async () => {
    try {
      const res = await fetch('/api/ratelimit/live');
      if (res.ok) setSnapshot(await res.json());
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchLive();
    const id = setInterval(fetchLive, 2500);
    return () => clearInterval(id);
  }, []);

  const handleSaveEndpoint = async (e) => {
    e.preventDefault();
    if (!form.url.trim()) {
      showToast('error', t('ratelimit.urlRequired'));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/ratelimit/endpoints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: form.url.trim(),
          method: form.method,
          mode: form.mode,
          protectionEnabled: form.protectionEnabled,
          manualConfig: {
            maxRequests: form.maxRequests !== '' ? Number(form.maxRequests) : null,
            windowSec: Number(form.windowSec) || 60,
            burstLimit: form.burstLimit !== '' ? Number(form.burstLimit) : null,
            scope: form.scope,
            safetyMarginPct: Number(form.safetyMarginPct) || 0,
            maxRetries: Number(form.maxRetries) || 0,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast('error', data.error || t('ratelimit.saveFailed'));
        return;
      }
      showToast('success', `${t('ratelimit.savedEndpoint')}: ${data.endpoint.key}`);
      fetchLive();
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleProbe = async (ep) => {
    setProbingKey(ep.key);
    try {
      const res = await fetch('/api/ratelimit/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: ep.url, method: ep.method }),
      });
      const data = await res.json();
      if (data.ok) {
        showToast('success', `${ep.method} ${ep.url} → HTTP ${data.httpStatus} (${data.endpoint?.detectionStatus})`);
      } else {
        showToast('error', data.error || t('ratelimit.probeFailed'));
      }
      fetchLive();
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setProbingKey('');
    }
  };

  const handleReset = async (key) => {
    await fetch('/api/ratelimit/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    fetchLive();
  };

  const handleDelete = async (key) => {
    await fetch(`/api/ratelimit/endpoints/${encodeURIComponent(key)}`, { method: 'DELETE' });
    fetchLive();
  };

  const handleEditRow = (ep) => {
    setForm({
      url: ep.url,
      method: ep.method,
      mode: ep.mode || 'hybrid',
      protectionEnabled: ep.protectionEnabled !== false,
      maxRequests: ep.manualConfig?.maxRequests ?? '',
      windowSec: ep.manualConfig?.windowSec ?? 60,
      burstLimit: ep.manualConfig?.burstLimit ?? '',
      scope: ep.scope || ep.manualConfig?.scope || 'unknown',
      safetyMarginPct: ep.manualConfig?.safetyMarginPct ?? 10,
      maxRetries: ep.manualConfig?.maxRetries ?? 2,
    });
  };

  const summary = snapshot?.summary || {};
  const endpoints = snapshot?.endpoints || [];

  const liveCards = [
    { k: t('ratelimit.capacity'), v: summary.totalCapacity || t('ratelimit.unknown'), Icon: Gauge, accent: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/20' },
    { k: t('ratelimit.remainingBudget'), v: summary.totalCapacity ? summary.totalRemaining : t('ratelimit.unknown'), Icon: CheckCircle2, accent: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20' },
    { k: t('ratelimit.waitingInQueue'), v: summary.waitingInQueue ?? 0, Icon: Clock, accent: 'text-sky-500 bg-sky-500/10 border-sky-500/20' },
    { k: t('ratelimit.activeCooldown'), v: `${summary.activeCooldownSec ?? 0}s`, Icon: Activity, accent: 'text-amber-500 bg-amber-500/10 border-amber-500/20' },
    { k: t('ratelimit.count429'), v: summary.throttled429Count ?? 0, Icon: AlertTriangle, accent: 'text-rose-500 bg-rose-500/10 border-rose-500/20' },
    { k: t('ratelimit.retryCount'), v: summary.retryCount ?? 0, Icon: RefreshCw, accent: 'text-purple-500 bg-purple-500/10 border-purple-500/20' },
    { k: t('ratelimit.utilization'), v: `${summary.utilizationPct ?? 0}%`, Icon: Sliders, accent: 'text-teal-500 bg-teal-500/10 border-teal-500/20' },
    { k: t('ratelimit.detectionFailures'), v: summary.detectionFailures ?? 0, Icon: Shield, accent: 'text-slate-500 bg-slate-500/10 border-slate-500/20' },
  ];

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold ${
            toast.type === 'error'
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
              : 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Live Monitoring Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {liveCards.map((c) => {
          const Icon = c.Icon;
          return (
            <div key={c.k} className="glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {c.k}
                </span>
                <span className={`w-8 h-8 rounded-xl border flex items-center justify-center ${c.accent}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2">{c.v}</div>
            </div>
          );
        })}
      </div>

      {/* Add / Override Endpoint Configuration */}
      <form onSubmit={handleSaveEndpoint} className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-indigo-500" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('ratelimit.configTitle')}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('ratelimit.configSub')}</p>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={form.protectionEnabled}
              onChange={(e) => setForm({ ...form, protectionEnabled: e.target.checked })}
              className="rounded border-slate-300"
            />
            {t('ratelimit.protectionToggle')}
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">HTTP Method</label>
            <select
              value={form.method}
              onChange={(e) => setForm({ ...form, method: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm font-semibold"
            >
              {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.endpointUrl')}</label>
            <input
              type="text"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder="https://api.example.com/v1/auth/otp/request"
              className="w-full rounded-xl border px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.detectionMode')}</label>
            <select
              value={form.mode}
              onChange={(e) => setForm({ ...form, mode: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm font-semibold"
            >
              <option value="auto">{t('ratelimit.modeAuto')}</option>
              <option value="manual">{t('ratelimit.modeManual')}</option>
              <option value="hybrid">{t('ratelimit.modeHybrid')}</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.maxRequests')}</label>
            <input
              type="number"
              min={1}
              value={form.maxRequests}
              onChange={(e) => setForm({ ...form, maxRequests: e.target.value })}
              placeholder="Optional"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.windowSec')}</label>
            <input
              type="number"
              min={1}
              value={form.windowSec}
              onChange={(e) => setForm({ ...form, windowSec: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.burstLimit')}</label>
            <input
              type="number"
              min={1}
              value={form.burstLimit}
              onChange={(e) => setForm({ ...form, burstLimit: e.target.value })}
              placeholder="Optional"
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.scope')}</label>
            <select
              value={form.scope}
              onChange={(e) => setForm({ ...form, scope: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm"
            >
              <option value="unknown">Unknown</option>
              <option value="ip">IP</option>
              <option value="user">User</option>
              <option value="api_key">API Key</option>
              <option value="global">Global</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.safetyMargin')}</label>
            <input
              type="number"
              min={0}
              max={50}
              value={form.safetyMarginPct}
              onChange={(e) => setForm({ ...form, safetyMarginPct: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('ratelimit.maxRetries')}</label>
            <input
              type="number"
              min={0}
              max={5}
              value={form.maxRetries}
              onChange={(e) => setForm({ ...form, maxRetries: e.target.value })}
              className="w-full rounded-xl border px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" /> {t('ratelimit.saveEndpointBtn')}
          </button>
        </div>
      </form>

      {/* Endpoint-wise Configuration & Live Status Table */}
      <div className="glass-card rounded-2xl p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {t('ratelimit.endpointTableTitle')} ({endpoints.length})
          </h3>
          <button
            type="button"
            onClick={fetchLive}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> {t('header.refresh')}
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/90 dark:bg-[#101f47]/90 text-slate-600 dark:text-slate-400 uppercase">
              <tr>
                <th className="px-3 py-2.5">Endpoint</th>
                <th className="px-3 py-2.5">Mode</th>
                <th className="px-3 py-2.5">{t('ratelimit.colStatus')}</th>
                <th className="px-3 py-2.5">{t('ratelimit.colLimit')}</th>
                <th className="px-3 py-2.5">{t('ratelimit.colRemaining')}</th>
                <th className="px-3 py-2.5">{t('ratelimit.colReset')}</th>
                <th className="px-3 py-2.5">{t('ratelimit.colScope')}</th>
                <th className="px-3 py-2.5">{t('ratelimit.colSource')}</th>
                <th className="px-3 py-2.5">429s</th>
                <th className="px-3 py-2.5">{t('ratelimit.colActions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {endpoints.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-8 text-center text-slate-400">
                    {t('ratelimit.noEndpoints')}
                  </td>
                </tr>
              ) : (
                endpoints.map((ep) => (
                  <tr key={ep.key} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                    <td className="px-3 py-2.5 font-mono max-w-[260px] truncate" title={ep.key}>
                      <span className="font-bold text-indigo-500 mr-1.5">{ep.method}</span>
                      {ep.url}
                    </td>
                    <td className="px-3 py-2.5 uppercase font-semibold">{ep.mode}</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={ep.effectiveStatus === 'UNKNOWN' ? 'WARNING' : ep.effectiveStatus === 'COOLDOWN' ? 'FAIL' : 'PASS'} />
                      <span className="ml-1.5 text-[11px] font-mono">{ep.effectiveStatus}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold">
                      {ep.detectedLimit ?? ep.manualConfig?.maxRequests ?? 'UNKNOWN'}
                    </td>
                    <td className="px-3 py-2.5 font-mono">{ep.remaining ?? '-'}</td>
                    <td className="px-3 py-2.5 font-mono">
                      {ep.cooldownRemainingSec > 0
                        ? `Cooldown ${ep.cooldownRemainingSec}s`
                        : ep.resetRemainingSec > 0
                        ? `${ep.resetRemainingSec}s`
                        : '-'}
                    </td>
                    <td className="px-3 py-2.5 uppercase font-mono">{ep.scope || 'unknown'}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{ep.effectiveSource}</td>
                    <td className={`px-3 py-2.5 font-mono font-bold ${(ep.stats?.throttled429Count || 0) > 0 ? 'text-rose-500' : ''}`}>
                      {ep.stats?.throttled429Count || 0}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={probingKey === ep.key}
                          onClick={() => handleProbe(ep)}
                          title={t('ratelimit.probeAction')}
                          className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${probingKey === ep.key ? 'animate-spin' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditRow(ep)}
                          title={t('ratelimit.overrideAction')}
                          className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 cursor-pointer"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReset(ep.key)}
                          title={t('ratelimit.resetAction')}
                          className="p-1.5 rounded-lg bg-slate-500/10 text-slate-400 hover:bg-slate-500/20 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ep.key)}
                          title="Delete"
                          className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
