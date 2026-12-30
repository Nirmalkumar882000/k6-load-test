import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import { FIELD_HELP } from '../fieldHelp.js';

const POPUP_W = 320;

/**
 * Small "i" button that opens a popup explaining a field: what it is and when to use it.
 * Content lives in src/fieldHelp.js (en + ta) and is looked up by `id`.
 */
export function InfoTip({ id, className = '' }) {
  const { t, i18n } = useTranslation();
  const lang = String(i18n.language || 'en').startsWith('ta') ? 'ta' : 'en';
  const entry = FIELD_HELP[id];
  const help = entry ? entry[lang] || entry.en : null;

  const btnRef = useRef(null);
  const popRef = useRef(null);
  const [pos, setPos] = useState(null); // { top, left } while open

  const close = () => setPos(null);

  const open = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(Math.max(12, r.left + r.width / 2 - POPUP_W / 2), window.innerWidth - POPUP_W - 12);
    const below = r.bottom + 8;
    // Flip above the button when there is little room below.
    const top = below + 220 > window.innerHeight ? Math.max(12, r.top - 8 - 200) : below;
    setPos({ top, left });
  };

  useEffect(() => {
    if (!pos) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [pos]);

  if (!help) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={`${t('sh.aboutField')}: ${help.title}`}
        aria-expanded={Boolean(pos)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (pos) close(); else open();
        }}
        className={`inline-flex items-center justify-center align-middle ml-1.5 w-4 h-4 rounded-full text-slate-400 hover:text-blue-500 dark:text-slate-500 dark:hover:text-blue-300 cursor-pointer ${className}`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>
      {pos &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={help.title}
            style={{ position: 'fixed', top: pos.top, left: pos.left, width: POPUP_W, zIndex: 80 }}
            className="rounded-xl border border-blue-300/60 dark:border-blue-400/30 bg-white dark:bg-[#14244f] shadow-2xl p-4 text-left normal-case tracking-normal font-normal"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm font-bold text-slate-900 dark:text-white">{help.title}</div>
              <button
                type="button"
                onClick={close}
                aria-label={t('sh.close')}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white text-lg leading-none cursor-pointer"
              >
                ×
              </button>
            </div>
            <dl className="mt-2 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <div>
                <dt className="font-semibold text-blue-600 dark:text-blue-300">{t('sh.whatItIs')}</dt>
                <dd>{help.what}</dd>
              </div>
              <div>
                <dt className="font-semibold text-blue-600 dark:text-blue-300">{t('sh.whenToUse')}</dt>
                <dd>{help.when}</dd>
              </div>
              {help.example && (
                <div>
                  <dt className="font-semibold text-blue-600 dark:text-blue-300">{t('sh.example')}</dt>
                  <dd className="font-mono text-[11px] break-all">{help.example}</dd>
                </div>
              )}
            </dl>
          </div>,
          document.body
        )}
    </>
  );
}
