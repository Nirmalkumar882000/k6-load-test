import React from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../StatusBadge.jsx';

export function ConnectionStatus({ result }) {
  const { t } = useTranslation();
  if (!result) return null;

  return (
    <div className="glass-card rounded-2xl p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t('database.connStatus')}</h4>
        <StatusBadge status={result.connected ? 'PASS' : 'FAIL'} />
      </div>
      {result.connected ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-slate-100/70 dark:bg-[#101f47]/70 p-3">
            <div className="text-slate-500 dark:text-slate-400">{t('da.engine', { defaultValue: 'Engine' })}</div>
            <div className="font-bold text-slate-900 dark:text-white uppercase mt-0.5">{result.type}</div>
          </div>
          <div className="rounded-xl bg-slate-100/70 dark:bg-[#101f47]/70 p-3">
            <div className="text-slate-500 dark:text-slate-400">{t('multidb.connLatency')}</div>
            <div className="font-bold text-emerald-500 mt-0.5">{result.latencyMs} ms</div>
          </div>
          <div className="rounded-xl bg-slate-100/70 dark:bg-[#101f47]/70 p-3">
            <div className="text-slate-500 dark:text-slate-400">{t('multidb.dbVersion')}</div>
            <div className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate mt-0.5" title={result.version}>
              {result.version}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300 font-mono">
          {result.code ? `[${result.code}] ` : ''}{result.error}
        </div>
      )}
    </div>
  );
}
