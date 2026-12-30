import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, Trash2 } from 'lucide-react';

/**
 * App-wide dialogs that replace window.alert / window.confirm.
 *   const dialog = useDialog();
 *   if (!(await dialog.confirm({ message, tone: 'danger' }))) return;
 *   await dialog.notify({ message, tone: 'success' });
 * tone: 'info' | 'warning' | 'danger' | 'success'
 */
const DialogContext = createContext(null);

const TONES = {
  info: { Icon: Info, ring: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300', btn: 'bg-blue-600 hover:bg-blue-500' },
  success: { Icon: CheckCircle2, ring: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300', btn: 'bg-emerald-600 hover:bg-emerald-500' },
  warning: { Icon: AlertTriangle, ring: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300', btn: 'bg-amber-600 hover:bg-amber-500' },
  danger: { Icon: Trash2, ring: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300', btn: 'bg-rose-600 hover:bg-rose-500' },
};

export function DialogProvider({ children }) {
  const { t } = useTranslation();
  const [dlg, setDlg] = useState(null);
  const resolver = useRef(null);
  const okRef = useRef(null);

  const open = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve;
    setDlg(opts);
  }), []);

  const close = useCallback((value) => {
    const r = resolver.current;
    resolver.current = null;
    setDlg(null);
    if (r) r(value);
  }, []);

  const api = useRef({
    confirm: (o) => open({ kind: 'confirm', tone: 'warning', ...(typeof o === 'string' ? { message: o } : o) }),
    notify: (o) => open({ kind: 'notify', tone: 'info', ...(typeof o === 'string' ? { message: o } : o) }),
  }).current;

  useEffect(() => {
    if (!dlg) return undefined;
    okRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(dlg.kind === 'confirm' ? false : true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dlg, close]);

  const tone = TONES[dlg?.tone] || TONES.info;
  const Icon = tone.Icon;
  const isConfirm = dlg?.kind === 'confirm';
  const title = dlg?.title || (isConfirm ? t('sh.dlgConfirm') : t('sh.dlgNotice'));

  return (
    <DialogContext.Provider value={api}>
      {children}
      {createPortal(
        <AnimatePresence>
          {dlg && (
            <motion.div
              key="dlg"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm print:hidden"
              onMouseDown={(e) => { if (e.target === e.currentTarget) close(isConfirm ? false : true); }}
            >
              <motion.div
                role={isConfirm ? 'alertdialog' : 'dialog'}
                aria-modal="true"
                aria-label={title}
                initial={{ opacity: 0, y: 12, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0f1c3f] shadow-2xl p-6"
              >
                <div className="flex items-start gap-4">
                  <span className={`shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center ${tone.ring}`}>
                    <Icon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line break-words">{dlg.message}</p>
                  </div>
                </div>
                <div className="mt-6 flex justify-end gap-2">
                  {isConfirm && (
                    <button
                      type="button"
                      onClick={() => close(false)}
                      className="px-4 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
                    >
                      {dlg.cancelLabel || t('sh.dlgCancel')}
                    </button>
                  )}
                  <button
                    ref={okRef}
                    type="button"
                    onClick={() => close(true)}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold text-white shadow cursor-pointer ${isConfirm ? tone.btn : TONES.info.btn}`}
                  >
                    {dlg.confirmLabel || (isConfirm ? t('sh.dlgYes') : t('sh.dlgOk'))}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </DialogContext.Provider>
  );
}

// Falls back to the native dialogs if used outside the provider, so nothing breaks.
export function useDialog() {
  const ctx = useContext(DialogContext);
  return ctx || {
    confirm: async (o) => window.confirm(typeof o === 'string' ? o : o.message),
    notify: async (o) => { window.alert(typeof o === 'string' ? o : o.message); return true; },
  };
}
