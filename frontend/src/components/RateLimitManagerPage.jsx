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
import { EmptyState } from './EmptyState.jsx';
import { StatusBadge } from './StatusBadge.jsx';
import { InfoTip } from './InfoTip.jsx';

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

export function RateLimitManagerPage({ onStartTest }) {
  const { t } = useTranslation();
  const [snapshot, setSnapshot] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [probingKey, setProbingKey] = useState('');
  const [toast, setToast] = useState(null);
  const [tab, setTab] = useState('endpoints');
  const [showMore, setShowMore] = useState(false);
  const [showPolicyAdvanced, setShowPolicyAdvanced] = useState(false);
  const [editingKey, setEditingKey] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [expandedKey, setExpandedKey] = useState('');
  const [confirmKey, setConfirmKey] = useState('');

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
      setTab('endpoints');
      setEditingKey('');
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

  const L = (k, d, opts) => t(`ratelimit.${k}`, { defaultValue: d, ...(opts || {}) });

  const totalThrottled = summary.throttled429Count ?? 0;
  const keyTiles = [
    liveCards[0],
    liveCards[1],
    { ...liveCards[4], alert: totalThrottled > 0 },
    { k: `${t('ratelimit.waitingInQueue')} / ${t('ratelimit.activeCooldown')}`, v: `${summary.waitingInQueue ?? 0} / ${summary.activeCooldownSec ?? 0}s`, Icon: Clock, accent: 'text-sky-500 bg-sky-500/10 border-sky-500/20' },
  ];
  const moreTiles = [liveCards[5], liveCards[6], liveCards[7]];

  const q = search.trim().toLowerCase();
  const filteredEndpoints = endpoints.filter(
    (ep) => !q || `${ep.method} ${ep.url}`.toLowerCase().includes(q)
  );
  const totalPages = Math.max(1, Math.ceil(filteredEndpoints.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageRows = filteredEndpoints.slice(pageStart, pageStart + pageSize);

  const statusLabel = (ep) =>
    ep.effectiveStatus === 'UNKNOWN'
      ? L('statusUnknown', 'Limit not detected')
      : ep.effectiveStatus === 'COOLDOWN'
      ? L('statusCooldown', 'Cooling down')
      : L('statusOk', 'Within limit');

  const editRow = (ep) => {
    handleEditRow(ep);
    setEditingKey(ep.key);
    const mc = ep.manualConfig || {};
    setShowPolicyAdvanced(
      (mc.burstLimit ?? '') !== '' ||
        (mc.safetyMarginPct ?? 10) !== 10 ||
        (mc.maxRetries ?? 2) !== 2 ||
        (ep.scope || mc.scope || 'unknown') !== 'unknown'
    );
    setTab('policy');
  };

  const fieldCls = 'w-full rounded-xl border px-3 py-2 text-sm';
  const labelCls = 'block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1';
  const helpCls = 'mt-1 text-[11px] text-slate-500 dark:text-slate-400';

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

      {/* Status summary + key metrics */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {L('summaryLine', '{{count}} endpoints · {{n429}} requests throttled (429)', {
              count: endpoints.length,
              n429: totalThrottled,
            })}
          </p>
          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
          >
            {showMore ? L('fewerMetrics', 'Fewer metrics') : L('moreMetrics', 'More metrics')}
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...keyTiles, ...(showMore ? moreTiles : [])].map((c) => {
            const Icon = c.Icon;
            return (
              <div
                key={c.k}
                className="glass-card rounded-2xl p-4"
                style={c.alert ? { borderLeftWidth: 4, borderLeftColor: '#f43f5e' } : undefined}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {c.k}
                  </span>
                  <span className={`w-8 h-8 rounded-xl border flex items-center justify-center ${c.accent}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div className={`text-2xl font-extrabold mt-2 ${c.alert ? 'text-rose-500' : 'text-slate-900 dark:text-white'}`}>
                  {c.v}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.03]"
      >
        {[
          { id: 'endpoints', label: `${L('tabEndpoints', 'Endpoints')} (${endpoints.length})`, Icon: Gauge },
          { id: 'policy', label: L('tabPolicy', 'Add / Edit policy'), Icon: Shield },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              tab === id
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'policy' && (
        <form onSubmit={handleSaveEndpoint} className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-blue-500" />
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('ratelimit.configTitle')}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('ratelimit.configSub')}</p>
              </div>
            </div>
            {editingKey && (
              <button
                type="button"
                onClick={() => { setForm(EMPTY_FORM); setEditingKey(''); setShowPolicyAdvanced(false); }}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {L('newPolicy', 'Start a new policy')}
              </button>
            )}
          </div>

          {editingKey && (
            <div className="rounded-xl border border-blue-400/30 bg-blue-500/10 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
              {L('editingBanner', 'Editing')}: <span className="font-mono font-semibold">{editingKey}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className={labelCls}>{L('httpMethod', 'HTTP Method')}<InfoTip id="rl_method" /></label>
              <select
                value={form.method}
                onChange={(e) => setForm({ ...form, method: e.target.value })}
                className={`${fieldCls} font-semibold`}
              >
                {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <label className={labelCls}>{t('ratelimit.endpointUrl')}<InfoTip id="rl_url" /></label>
              <input
                type="text"
                value={form.url}
                onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder="https://api.example.com/v1/auth/otp/request"
                className={`${fieldCls} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>{t('ratelimit.detectionMode')}<InfoTip id="rl_mode" /></label>
              <select
                value={form.mode}
                onChange={(e) => setForm({ ...form, mode: e.target.value })}
                className={`${fieldCls} font-semibold`}
              >
                <option value="auto">{t('ratelimit.modeAuto')}</option>
                <option value="manual">{t('ratelimit.modeManual')}</option>
                <option value="hybrid">{t('ratelimit.modeHybrid')}</option>
              </select>
              <p className={helpCls}>{L('helpMode', 'Auto reads the limit from response headers. Manual uses your numbers. Hybrid uses headers and falls back to your numbers.')}</p>
            </div>
            <div>
              <label className={labelCls}>{t('ratelimit.maxRequests')}<InfoTip id="rl_max" /></label>
              <input
                type="number"
                min={1}
                value={form.maxRequests}
                onChange={(e) => setForm({ ...form, maxRequests: e.target.value })}
                placeholder={L('optional', 'Optional')}
                className={fieldCls}
              />
              <p className={helpCls}>{L('helpMaxRequests', 'How many requests are allowed per window. Leave empty to auto-detect.')}</p>
            </div>
            <div>
              <label className={labelCls}>{t('ratelimit.windowSec')}<InfoTip id="rl_window" /></label>
              <input
                type="number"
                min={1}
                value={form.windowSec}
                onChange={(e) => setForm({ ...form, windowSec: e.target.value })}
                className={fieldCls}
              />
              <p className={helpCls}>{L('helpWindow', 'Length of the time window, in seconds.')}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 p-4 flex items-start justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">{t('ratelimit.protectionToggle')}<InfoTip id="rl_protection" /></div>
              <p className={helpCls}>{L('helpProtection', 'Turn this off only if you want the test to hit the limit on purpose (an intentional 429 stress test).')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.protectionEnabled}
              onClick={() => setForm({ ...form, protectionEnabled: !form.protectionEnabled })}
              className={`relative shrink-0 w-11 h-6 rounded-full transition cursor-pointer ${
                form.protectionEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-white/20'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  form.protectionEnabled ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowPolicyAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              {showPolicyAdvanced ? L('hideAdvanced', 'Hide advanced options') : L('showAdvanced', 'Show advanced options')}
            </button>
            {showPolicyAdvanced && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className={labelCls}>{t('ratelimit.burstLimit')}<InfoTip id="rl_burst" /></label>
                  <input
                    type="number"
                    min={1}
                    value={form.burstLimit}
                    onChange={(e) => setForm({ ...form, burstLimit: e.target.value })}
                    placeholder={L('optional', 'Optional')}
                    className={fieldCls}
                  />
                  <p className={helpCls}>{L('helpBurst', 'Extra requests allowed in a short spike.')}</p>
                </div>
                <div>
                  <label className={labelCls}>{t('ratelimit.scope')}<InfoTip id="rl_scope" /></label>
                  <select
                    value={form.scope}
                    onChange={(e) => setForm({ ...form, scope: e.target.value })}
                    className={fieldCls}
                  >
                    <option value="unknown">{L('scopeUnknown', 'Unknown')}</option>
                    <option value="ip">IP</option>
                    <option value="user">{L('scopeUser', 'User')}</option>
                    <option value="api_key">API Key</option>
                    <option value="global">{L('scopeGlobal', 'Global')}</option>
                  </select>
                  <p className={helpCls}>{L('helpScope', 'Who the limit applies to: each IP, each user, each API key, or everyone.')}</p>
                </div>
                <div>
                  <label className={labelCls}>{t('ratelimit.safetyMargin')}<InfoTip id="rl_safety" /></label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={form.safetyMarginPct}
                    onChange={(e) => setForm({ ...form, safetyMarginPct: e.target.value })}
                    className={fieldCls}
                  />
                  <p className={helpCls}>{L('helpSafety', 'Stay this many percent below the limit to avoid hitting it.')}</p>
                </div>
                <div>
                  <label className={labelCls}>{t('ratelimit.maxRetries')}<InfoTip id="rl_retries" /></label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={form.maxRetries}
                    onChange={(e) => setForm({ ...form, maxRetries: e.target.value })}
                    className={fieldCls}
                  />
                  <p className={helpCls}>{L('helpRetries', 'How many times to retry after a 429 response.')}</p>
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold shadow cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" /> {t('ratelimit.saveEndpointBtn')}
            </button>
          </div>
        </form>
      )}

      {tab === 'endpoints' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {t('ratelimit.endpointTableTitle')} ({filteredEndpoints.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder={L('searchEndpoints', 'Search endpoints…')}
                className="px-3 py-1.5 rounded-xl border text-xs w-56"
              /><InfoTip id="rl_search" />
              <button
                type="button"
                onClick={fetchLive}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> {t('header.refresh')}
              </button>
              <button
                type="button"
                onClick={() => { setForm(EMPTY_FORM); setEditingKey(''); setShowPolicyAdvanced(false); setTab('policy'); }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> {L('addEndpoint', 'Add endpoint')}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/90 dark:bg-[#101f47]/90 text-slate-600 dark:text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2.5">{L('colEndpoint', 'Endpoint')}</th>
                  <th className="px-3 py-2.5">{t('ratelimit.colStatus')}</th>
                  <th className="px-3 py-2.5">{t('ratelimit.colLimit')}</th>
                  <th className="px-3 py-2.5">{t('ratelimit.colRemaining')}</th>
                  <th className="px-3 py-2.5">{t('ratelimit.colReset')}</th>
                  <th className="px-3 py-2.5">429s</th>
                  <th className="px-3 py-2.5">{t('ratelimit.colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 text-center text-slate-400">
                      {q ? <div className="py-8">{L('noMatch', 'No endpoints match your search.')}</div> : (
                        <EmptyState icon={Gauge} title={t('ratelimit.noEndpoints')} hint={t('sh.emptyHint')} actionLabel={t('sh.runTest')} onAction={onStartTest} />
                      )}
                    </td>
                  </tr>
                ) : (
                  pageRows.map((ep) => {
                    const open = expandedKey === ep.key;
                    const confirming = confirmKey === ep.key;
                    return (
                      <React.Fragment key={ep.key}>
                        <tr className="hover:bg-slate-50 dark:hover:bg-white/[0.02] align-top">
                          <td className="px-3 py-3 min-w-[260px]">
                            <div className="font-mono break-all" title={ep.key}>
                              <span className="font-bold text-blue-500 mr-1.5">{ep.method}</span>
                              {ep.url}
                            </div>
                            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {L('metaMode', 'Mode')}: <span className="uppercase font-semibold">{ep.mode}</span>
                              {' · '}{t('ratelimit.colScope')}: <span className="uppercase font-semibold">{ep.scope || 'unknown'}</span>
                              {' · '}{t('ratelimit.colSource')}: <span className="font-mono">{ep.effectiveSource}</span>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <StatusBadge status={ep.effectiveStatus === 'UNKNOWN' ? 'WARNING' : ep.effectiveStatus === 'COOLDOWN' ? 'FAIL' : 'PASS'} />
                            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {statusLabel(ep)} <span className="font-mono">({ep.effectiveStatus})</span>
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono font-bold">
                            {ep.detectedLimit ?? ep.manualConfig?.maxRequests ?? L('unknownLimit', 'UNKNOWN')}
                          </td>
                          <td className="px-3 py-3 font-mono">{ep.remaining ?? '-'}</td>
                          <td className="px-3 py-3 font-mono">
                            {ep.cooldownRemainingSec > 0
                              ? L('cooldownSec', 'Cooldown {{n}}s', { n: ep.cooldownRemainingSec })
                              : ep.resetRemainingSec > 0
                              ? `${ep.resetRemainingSec}s`
                              : '-'}
                          </td>
                          <td className={`px-3 py-3 font-mono font-bold ${(ep.stats?.throttled429Count || 0) > 0 ? 'text-rose-500' : ''}`}>
                            {ep.stats?.throttled429Count || 0}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => editRow(ep)}
                                title={t('ratelimit.overrideAction')}
                                className="px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 font-semibold cursor-pointer"
                              >
                                {L('edit', 'Edit')}
                              </button>
                              <button
                                type="button"
                                onClick={() => { setExpandedKey(open ? '' : ep.key); setConfirmKey(''); }}
                                aria-expanded={open}
                                className="px-2.5 py-1 rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300 hover:bg-slate-500/20 font-semibold cursor-pointer"
                              >
                                {L('more', 'More')} {open ? '▴' : '▾'}
                              </button>
                            </div>
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-slate-50/70 dark:bg-white/[0.02]">
                            <td colSpan={7} className="px-3 py-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={probingKey === ep.key}
                                  onClick={() => handleProbe(ep)}
                                  title={t('ratelimit.probeAction')}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-300 hover:bg-blue-500/20 font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  <RefreshCw className={`w-3.5 h-3.5 ${probingKey === ep.key ? 'animate-spin' : ''}`} />
                                  {L('detectNow', 'Detect limit now')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReset(ep.key)}
                                  title={t('ratelimit.resetAction')}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300 hover:bg-slate-500/20 font-semibold cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  {L('resetCounters', 'Reset counters')}
                                </button>
                                {!confirming ? (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKey(ep.key)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 font-semibold cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    {L('deleteEndpoint', 'Delete')}
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10">
                                    <span className="text-rose-600 dark:text-rose-300 font-semibold">
                                      {L('confirmDelete', 'Delete this endpoint?')}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => { handleDelete(ep.key); setConfirmKey(''); setExpandedKey(''); }}
                                      className="px-2.5 py-0.5 rounded-md bg-rose-600 text-white font-bold cursor-pointer"
                                    >
                                      {L('yesDelete', 'Yes, delete')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKey('')}
                                      className="px-2.5 py-0.5 rounded-md bg-slate-500/20 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                                    >
                                      {L('cancel', 'Cancel')}
                                    </button>
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredEndpoints.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-3">
                <span>
                  {L('showing', 'Showing')} {pageStart + 1}–{Math.min(pageStart + pageSize, filteredEndpoints.length)} {L('of', 'of')} {filteredEndpoints.length}
                </span>
                <label className="flex items-center gap-1.5">
                  {L('rowsPerPage', 'Rows per page')}<InfoTip id="rl_pageSize" />
                  <select
                    value={pageSize}
                    onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                    className="px-2 py-1 rounded-lg border"
                  >
                    {[10, 25, 50].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              </div>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage(safePage - 1)}
                    className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {L('prev', 'Previous')}
                  </button>
                  <span className="font-semibold">{safePage} / {totalPages}</span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage(safePage + 1)}
                    className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {L('next', 'Next')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
