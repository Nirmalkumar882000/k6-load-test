import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from './StatusBadge.jsx';

// Metrics shown in the comparison. `lowerIsBetter` drives the colour of the delta.
const COMPARE_METRICS = [
  { key: 'avgMs', label: 'Avg latency', unit: ' ms', lowerIsBetter: true },
  { key: 'p95Ms', label: 'P95 latency', unit: ' ms', lowerIsBetter: true },
  { key: 'errorRatePercent', label: 'Error rate', unit: '%', lowerIsBetter: true },
  { key: 'rps', label: 'Requests / sec', unit: '', lowerIsBetter: false },
  { key: 'totalRequests', label: 'Total requests', unit: '', lowerIsBetter: null }, // volume, not a quality metric
];

function toNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function ComparePanel({ a, b, numFmt, onClear }) {
  const formatValue = (v, unit) => (v === null || v === undefined || v === '' ? '—' : `${numFmt.format(Number(v))}${unit}`);

  return (
    <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">Run comparison</h3>
        <button onClick={onClear} className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
          Clear selection
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-600 dark:text-slate-400 uppercase">
            <tr>
              <th className="px-3 py-2">Metric</th>
              <th className="px-3 py-2">
                <div className="font-mono normal-case">{a.runId}</div>
                <div className="normal-case font-normal">{a.apiName} · {a.testType}</div>
              </th>
              <th className="px-3 py-2">
                <div className="font-mono normal-case">{b.runId}</div>
                <div className="normal-case font-normal">{b.apiName} · {b.testType}</div>
              </th>
              <th className="px-3 py-2">Change (B vs A)</th>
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
                  <td className="px-3 py-2 font-semibold">{m.label}</td>
                  <td className="px-3 py-2">{formatValue(va, m.unit)}</td>
                  <td className="px-3 py-2">{formatValue(vb, m.unit)}</td>
                  <td className={`px-3 py-2 font-semibold ${deltaCls}`}>{deltaText}</td>
                </tr>
              );
            })}
            <tr>
              <td className="px-3 py-2 font-semibold">Final result</td>
              <td className="px-3 py-2"><StatusBadge status={a.finalResult} /></td>
              <td className="px-3 py-2"><StatusBadge status={b.finalResult} /></td>
              <td className="px-3 py-2 text-slate-500">{a.finalResult === b.finalResult ? 'Same' : 'Different'}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500">
        Green = B is better, red = B is worse. Latency and error rate: lower is better. RPS: higher is better.
      </p>
    </div>
  );
}

// Rounds deltas to two decimals without locale grouping, so small values stay readable.
function numFmtDelta(n) {
  return Math.abs(n) >= 100 ? String(Math.round(n)) : String(Math.round(n * 100) / 100);
}

export function HistoryPage({ runs, onSelectRun }) {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState([]); // up to two runIds, in tick order
  const numFmt = new Intl.NumberFormat(i18n.language || 'en');

  const filtered = (runs || []).filter((r) => {
    const ch = r.channel || (r.environment === 'logistic' ? 'mobile' : 'website');
    return filter === 'all' || ch === filter;
  });

  const toggleSelected = (runId) => {
    setSelected((prev) => {
      if (prev.includes(runId)) return prev.filter((id) => id !== runId);
      if (prev.length >= 2) return [prev[1], runId]; // keep the two most recent ticks
      return [...prev, runId];
    });
  };

  const runById = (id) => (runs || []).find((r) => r.runId === id);
  const compareA = selected.length === 2 ? runById(selected[0]) : null;
  const compareB = selected.length === 2 ? runById(selected[1]) : null;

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
              onClick={() => setFilter(f)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase transition ${
                filter === f
                  ? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {t(`history.${f}`)}
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs text-slate-500">
        Tick two runs to compare them.{selected.length > 0 ? ` Selected: ${selected.length}/2` : ''}
      </p>

      {compareA && compareB && (
        <ComparePanel a={compareA} b={compareB} numFmt={numFmt} onClear={() => setSelected([])} />
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 uppercase">
            <tr>
              <th className="px-3 py-2">Compare</th>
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
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
            {filtered.map((r) => {
              const ch = r.channel || (r.environment === 'logistic' ? 'mobile' : 'website');
              const isSelected = selected.includes(r.runId);
              return (
                <tr
                  key={r.runId}
                  className={`transition-colors ${
                    isSelected ? 'bg-indigo-50 dark:bg-indigo-950/40' : 'hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30'
                  }`}
                >
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={isSelected}
                      onChange={() => toggleSelected(r.runId)}
                      aria-label={`Compare run ${r.runId}`}
                    />
                  </td>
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
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                    >
                      {t('history.viewDashboard')}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
