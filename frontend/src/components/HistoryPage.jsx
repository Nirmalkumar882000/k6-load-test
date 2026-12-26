import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from './StatusBadge.jsx';

export function HistoryPage({ runs, onSelectRun }) {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState('all');
  const numFmt = new Intl.NumberFormat(i18n.language || 'en');

  const filtered = (runs || []).filter((r) => {
    const ch = r.channel || (r.environment === 'logistic' ? 'mobile' : 'website');
    return filter === 'all' || ch === filter;
  });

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

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-100/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 uppercase">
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
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
            {filtered.map((r) => {
              const ch = r.channel || (r.environment === 'logistic' ? 'mobile' : 'website');
              return (
                <tr key={r.runId} className="hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition-colors">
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
