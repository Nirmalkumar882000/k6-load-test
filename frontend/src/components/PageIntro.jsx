import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb, ArrowRight, X } from 'lucide-react';

/**
 * One-line "what is this page for / what next" banner shown at the top of a page.
 * Dismissal is remembered per page in localStorage, so it never nags.
 */
export function PageIntro({ id, text, nextLabel, onNext }) {
  const { t } = useTranslation();
  const key = `k6-intro-dismissed-${id}`;
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  if (hidden || !text) return null;

  const dismiss = () => {
    setHidden(true);
    try { localStorage.setItem(key, '1'); } catch { /* ignore */ }
  };

  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-blue-300/60 dark:border-blue-400/25 bg-blue-50 dark:bg-blue-500/10 px-4 py-3 print:hidden">
      <Lightbulb className="w-4 h-4 text-blue-600 dark:text-blue-300 shrink-0" />
      <p className="flex-1 min-w-[200px] text-sm text-slate-700 dark:text-slate-200">{text}</p>
      {nextLabel && onNext && (
        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white shadow"
        >
          {nextLabel} <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={dismiss}
        title={t('sh.hideTip')}
        aria-label={t('sh.hideTip')}
        className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/10"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
