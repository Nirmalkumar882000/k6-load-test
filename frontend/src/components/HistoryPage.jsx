import { History } from 'lucide-react';
import { EmptyState } from './EmptyState.jsx';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from './StatusBadge.jsx';
import { InfoTip } from './InfoTip.jsx';

// Metrics shown in the comparison. `lowerIsBetter` drives the colour of the delta.
const COMPARE_METRICS = [
  { key: 'avgMs', label: 'avgMs', unit: ' ms', lowerIsBetter: true },
  { key: 'p95Ms', label: 'p95Ms', unit: ' ms', lowerIsBetter: true },
  { key: 'errorRatePercent', label: 'errorRatePercent', unit: '%', lowerIsBetter: true },
  { key: 'rps', label: 'rps', unit: '', lowerIsBetter: false },
  { key: 'totalRequests', label: 'totalRequests', unit: '', lowerIsBetter: null }, // volume, not a quality metric
];

function toNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function judge(a, b, m) {
  const va = toNumber(a[m.key]);
  const vb = toNumber(b[m.key]);
  if (va === null || vb === null || m.lowerIsBetter === null) return null;
  if (vb === va) return 'same';
  return (m.lowerIsBetter ? vb < va : vb > va) ? 'better' : 'worse';
}

function ComparePanel({ a, b, numFmt, onClear }) {
  const { t } = useTranslation();
  const verdicts = COMPARE_METRICS.map((m) => judge(a, b, m)).filter(Boolean);
  const betterCount = verdicts.filter((x) => x === 'better').length;
  const worseCount = verdicts.filter((x) => x === 'worse').length;
  const summary =
    worseCount === 0 && betterCount === 0
      ? t('re.cmpSame')
      : worseCount === 0
      ? t('re.cmpBetter', { n: betterCount, total: verdicts.length })
      : betterCount === 0
      ? t('re.cmpWorse', { n: worseCount, total: verdicts.length })
      : t('re.cmpMixed', { better: betterCount, worse: worseCount, total: verdicts.length });
  const summaryCls =
    worseCount === 0 && betterCount > 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : betterCount === 0 && worseCount > 0
      ? 'text-rose-600 dark:text-rose-400'
      : 'text-slate-700 dark:text-slate-200';
  const formatValue = (v, unit) => (v === null || v === undefined || v === '' ? '—' : `${numFmt.format(Number(v))}${unit}`);

  return (
    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t('re.runComparison')}</h3>
        <button onClick={onClear} className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
          {t('re.clearSelection')}
        </button>
      </div>

      <p className={`text-sm font-semibold ${summaryCls}`}>{summary}</p>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-600 dark:text-slate-400 uppercase">
            <tr>
              <th className="px-3 py-2">{t('re.metric')}</th>
              <th className="px-3 py-2">
                <div className="font-bold">{t('re.runA')}</div>
                <div className="font-mono normal-case">{a.runId}</div>
                <div className="normal-case font-normal">{a.apiName} · {a.testType}</div>
              </th>
              <th className="px-3 py-2">
                <div className="font-bold">{t('re.runB')}</div>
                <div className="font-mono normal-case">{b.runId}</div>
                <div className="normal-case font-normal">{b.apiName} · {b.testType}</div>
              </th>
              <th className="px-3 py-2">{t('re.whatChanged')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
            {COMPARE_METRICS.map((m) => {
              const va = toNumber(a[m.key]);
              const vb = toNumber(b[m.key]);
              const delta = va !== null && vb !== null ? vb - va : null;
              let deltaCls = 'text-slate-500';
              if (delta !== null && delta !== 0 && m.lowerIsBetter !== null) {
                const better = m.lowerIsBetter ? delta < 0 : delta > 0;
                deltaCls = better ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
              }
              const deltaText =
                delta === null
                  ? '—'
                  : `${delta > 0 ? '+' : ''}${numFmtDelta(delta)}${m.unit}`;
              return (
                <tr key={m.key}>
                  <td className="px-3 py-2 font-semibold">{t(`re.compareMetric.${m.label}`)}</td>
                  <td className="px-3 py-2">{formatValue(va, m.unit)}</td>
                  <td className="px-3 py-2">{formatValue(vb, m.unit)}</td>
                  <td className={`px-3 py-2 font-semibold ${deltaCls}`}>{deltaText}{(() => { const j = judge(a, b, m); return j ? <span className="ml-1.5 text-[10px] font-bold uppercase">{j === 'better' ? t('re.better') : j === 'worse' ? t('re.worse') : t('re.same')}</span> : null; })()}</td>
                </tr>
              );
            })}
            <tr>
              <td className="px-3 py-2 font-semibold">{t('re.finalResult')}</td>
              <td className="px-3 py-2"><StatusBadge status={a.finalResult} /></td>
              <td className="px-3 py-2"><StatusBadge status={b.finalResult} /></td>
              <td className="px-3 py-2 text-slate-500">{a.finalResult === b.finalResult ? t('re.sameWord') : t('re.different')}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">
        {t('re.legend')}
      </p>
    </div>
  );
}

// Rounds deltas to two decimals without locale grouping, so small values stay readable.
function numFmtDelta(n) {
  return Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 100) / 100);
}

const PAGE_SIZES = [10, 25, 50];

function pageList(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, current, current - 1, current + 1]);
  const nums = [...set].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}

function Slot({ label, run, onClear }) {
  const { t } = useTranslation();
  return (
    <div
      className={`flex-1 min-w-[220px] flex items-center gap-3 rounded-xl border px-3 py-2.5 ${
        run
          ? 'border-blue-400/40 bg-blue-500/10'
          : 'border-dashed border-slate-300 dark:border-white/15 bg-slate-50/60 dark:bg-white/[0.02]'
      }`}
    >
      <span
        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold ${
          run ? 'bg-blue-600 text-white' : 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-slate-400'
        }`}
      >
        {label}
      </span>
      {run ? (
        <div className="min-w-0 flex-1">
          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white truncate">{run.runId}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{run.apiName} · {run.testType}</div>
        </div>
      ) : (
        <div className="text-xs text-slate-500 dark:text-slate-400">{t('re.pickRun', { label })}</div>
      )}
      {run && (
        <button
          type="button"
          onClick={onClear}
          aria-label={t('re.removeRun', { label })}
          className="text-slate-400 hover:text-rose-500 text-lg leading-none cursor-pointer"
        >
          ×
        </button>
      )}
    </div>
  );
}

export function HistoryPage({ runs, onSelectRun, onStartTest }) {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState([]); // up to two runIds: [A, B]
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const numFmt = new Intl.NumberFormat(i18n.language || 'en');

  const filtered = (runs || []).filter((r) => {
    const ch = r.channel || (r.environment === 'logistic' ? 'mobile' : 'website');
    return filter === 'all' || ch === filter;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const pageRows = filtered.slice(start, start + pageSize);

  const toggleSelected = (runId) => {
    setSelected((prev) => {
      if (prev.includes(runId)) return prev.filter((id) => id !== runId);
      if (prev.length >= 2) return [prev[1], runId]; // replace the older pick
      return [...prev, runId];
    });
  };

  const runById = (id) => (runs || []).find((r) => r.runId === id);
  const runA = selected[0] ? runById(selected[0]) : null;
  const runB = selected[1] ? runById(selected[1]) : null;

  return (
    <div className="glass-card rounded-2xl p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          {t('history.title', { count: numFmt.format(filtered.length) })}
        </h2>
        <div className="flex gap-2">
          {['all', 'website', 'mobile'].map((f) => (
            <button
              key={f}
              onClick={() => { setFilter(f); setPage(1); }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase transition cursor-pointer ${
                filter === f
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow'
                  : 'bg-slate-100 dark:bg-[#18295a] text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {t(`history.${f}`)}
            </button>
          ))}<InfoTip id="misc_historyChannel" />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t('re.compareTwo')}<InfoTip id="misc_historyCompare" /></h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('re.compareHint')}
            </p>
          </div>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => setSelected([])}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {t('re.clearSelection')}
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Slot label="A" run={runA} onClear={() => setSelected((p) => p.filter((id) => id !== selected[0]))} />
          <span className="text-xs font-bold text-slate-400">{t('re.vs')}</span>
          <Slot label="B" run={runB} onClear={() => setSelected((p) => p.filter((id) => id !== selected[1]))} />
        </div>
        {runA && runB && <ComparePanel a={runA} b={runB} numFmt={numFmt} onClear={() => setSelected([])} />}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100/80 dark:bg-[#101f47]/70 text-slate-600 dark:text-slate-400 uppercase">
            <tr>
              <th className="px-3 py-2">{t('history.colRunId')}</th>
              <th className="px-3 py-2">{t('history.colChannel')}</th>
              <th className="px-3 py-2">{t('history.colApi')}</th>
              <th className="px-3 py-2">{t('history.colType')}</th>
              <th className="px-3 py-2">{t('history.colReqs')}</th>
              <th className="px-3 py-2">{t('history.colFailPct')}</th>
              <th className="px-3 py-2">{t('history.colRps')}</th>
              <th className="px-3 py-2">{t('history.colAvg')}</th>
              <th className="px-3 py-2">{t('history.colP95')}</th>
              <th className="px-3 py-2">{t('history.colVerdict')}</th>
              <th className="px-3 py-2">{t('history.colAction')}</th>
              <th className="px-3 py-2">{t('re.compare')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
            {pageRows.map((r) => {
              const ch = r.channel || (r.environment === 'logistic' ? 'mobile' : 'website');
              const idx = selected.indexOf(r.runId);
              const isSelected = idx !== -1;
              return (
                <tr
                  key={r.runId}
                  className={`transition-colors ${
                    isSelected ? 'bg-blue-50 dark:bg-blue-500/10' : 'hover:bg-blue-50/40 dark:hover:bg-blue-500/5'
                  }`}
                >
                  <td className="px-3 py-2.5 font-mono font-semibold">{r.runId}</td>
                  <td className="px-3 py-2.5 uppercase">{t(`history.${ch}`, { defaultValue: ch })}</td>
                  <td className="px-3 py-2.5">{r.apiName}</td>
                  <td className="px-3 py-2.5 uppercase">{r.testType}</td>
                  <td className="px-3 py-2.5">{numFmt.format(r.totalRequests || 0)}</td>
                  <td className="px-3 py-2.5">{r.errorRatePercent}%</td>
                  <td className="px-3 py-2.5">{r.rps}</td>
                  <td className="px-3 py-2.5">{r.avgMs} ms</td>
                  <td className="px-3 py-2.5">{r.p95Ms} ms</td>
                  <td className="px-3 py-2.5"><StatusBadge status={r.finalResult} /></td>
                  <td className="px-3 py-2.5">
                    <button
                      onClick={() => onSelectRun(r.runId)}
                      className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                    >
                      {t('history.viewDashboard')}
                    </button>
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSelected(r.runId)}
                      aria-pressed={isSelected}
                      aria-label={t('re.compareRun', { id: r.runId })}
                      className={`px-3 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-blue-400'
                      }`}
                    >
                      {isSelected ? (idx === 0 ? 'A ✓' : 'B ✓') : t('re.compare')}
                    </button>
                  </td>
                </tr>
              );
            })}
            {pageRows.length === 0 && (
              <tr>
                <td colSpan={12}>
                  <EmptyState icon={History} title={t('re.noRuns')} hint={t('sh.emptyHint')} actionLabel={t('sh.runTest')} onAction={onStartTest} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-3">
            <span>
              {t('re.showing', { from: numFmt.format(start + 1), to: numFmt.format(Math.min(start + pageSize, filtered.length)), total: numFmt.format(filtered.length) })}
            </span>
            <label className="flex items-center gap-1.5">
              {t('re.rowsPerPage')}<InfoTip id="misc_historyPageSize" />
              <select
                value={pageSize}
                onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                className="px-2 py-1 rounded-lg bg-white dark:bg-[#0c1a40] border border-slate-300 dark:border-white/10"
              >
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage(safePage - 1)}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                {t('re.previous')}
              </button>
              {pageList(safePage, totalPages).map((n, i) =>
                n === '…' ? (
                  <span key={`g${i}`} className="px-1.5 text-slate-400">…</span>
                ) : (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    aria-current={n === safePage ? 'page' : undefined}
                    className={`min-w-[2rem] px-2 py-1 rounded-lg border cursor-pointer ${
                      n === safePage
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'border-slate-200 dark:border-white/10 hover:border-blue-400'
                    }`}
                  >
                    {n}
                  </button>
                )
              )}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage(safePage + 1)}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/10 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                {t('re.next')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
