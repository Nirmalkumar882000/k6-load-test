import React from 'react';
import { useTranslation } from 'react-i18next';

export function DatabaseMetrics({ metrics }) {
  const { t } = useTranslation();
  if (!metrics) return null;

  return (
    <div className="glass-card rounded-2xl p-5 space-y-3">
      <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t('multidb.poolMetrics')}</h4>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        {[
          { k: 'Max Conns', v: metrics.maxConnections ?? 'N/A' },
          { k: 'Total Conns', v: metrics.totalConnections ?? 'N/A' },
          { k: 'Active', v: metrics.activeConnections ?? 'N/A' },
          { k: 'Idle', v: metrics.idleConnections ?? 'N/A' },
          { k: 'Utilization', v: metrics.utilizationPercent !== null && metrics.utilizationPercent !== undefined ? `${metrics.utilizationPercent}%` : 'N/A' },
        ].map((m) => (
          <div key={m.k} className="rounded-xl bg-slate-100/70 dark:bg-slate-900/70 p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.k}</div>
            <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{m.v}</div>
          </div>
        ))}
      </div>
      {metrics.note && <p className="text-[11px] text-amber-500">{metrics.note}</p>}
    </div>
  );
}
