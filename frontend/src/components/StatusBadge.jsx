import React from 'react';
import { useTranslation } from 'react-i18next';

export function StatusBadge({ status }) {
  const { t } = useTranslation();
  const s = String(status || 'NOT COLLECTED').toUpperCase();
  let cls = 'bg-slate-100 dark:bg-[#18295a]/80 text-slate-700 dark:text-slate-300 ring-slate-500/25';
  let dot = 'bg-slate-400';

  if (s === 'PASS' || s === 'FAST' || s === 'COLLECTED') {
    cls = 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-500/30';
    dot = 'bg-emerald-500';
  } else if (s === 'FAIL' || s === 'SLOW' || s === 'CRITICAL' || s === 'HIGH') {
    cls = 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 ring-rose-500/30';
    dot = 'bg-rose-500';
  } else if (s === 'WARNING' || s === 'MEDIUM' || s === 'INCOMPLETE') {
    cls = 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 ring-amber-500/30';
    dot = 'bg-amber-400';
  }

  const label = t(`status.${s}`, { defaultValue: t(`re.status.${s}`, { defaultValue: s }) });

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
