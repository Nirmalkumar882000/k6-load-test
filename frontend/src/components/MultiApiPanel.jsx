import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, Copy, ChevronDown, ChevronRight, ArrowUp, ArrowDown, Wand2 } from 'lucide-react';
import { InfoTip } from './InfoTip.jsx';

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

let seq = 0;
export function newApi(partial = {}) {
  seq += 1;
  return {
    key: `api-${Date.now()}-${seq}`,
    enabled: true,
    name: '',
    method: 'GET',
    url: '',
    authMode: 'none', // none | bearer | cookie
    bearerToken: '',
    cookieHeader: '',
    expectedStatus: '200,201',
    headersText: '',
    payloadText: '',
    open: false,
    ...partial,
  };
}

/** 'empty' | 'scheme' | null — the API URL must be a full http(s) address. */
export function urlProblem(url) {
  const u = String(url || '').trim();
  if (!u) return 'empty';
  return /^https?:\/\/\S+$/i.test(u) ? null : 'scheme';
}

export function jsonError(text) {
  if (!String(text || '').trim()) return null;
  try { JSON.parse(text); return null; } catch (e) { return e.message; }
}

const fieldCls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const labelCls = 'block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1';

/**
 * "Multiple APIs" tab: a list of independent APIs that are all called in every iteration of one test.
 * One failing API does not stop the others.
 */
export function MultiApiPanel({ apis, setApis, gapMs, setGapMs }) {
  const { t } = useTranslation();
  const [allOpen, setAllOpen] = useState(false);
  const [allAuth, setAllAuth] = useState('bearer');
  const [allValue, setAllValue] = useState('');
  const [allStatus, setAllStatus] = useState('');

  const move = (key, dir) =>
    setApis((prev) => {
      const i = prev.findIndex((a) => a.key === key);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const setAllEnabled = (on) => setApis((prev) => prev.map((a) => ({ ...a, enabled: on })));
  const applyAll = () =>
    setApis((prev) =>
      prev.map((a) => ({
        ...a,
        authMode: allAuth,
        bearerToken: allAuth === 'bearer' ? allValue : a.bearerToken,
        cookieHeader: allAuth === 'cookie' ? allValue : a.cookieHeader,
        expectedStatus: allStatus.trim() ? allStatus.trim() : a.expectedStatus,
      }))
    );
  const dupCount = {};
  apis.forEach((a) => {
    const k = `${a.method} ${a.url.trim()}`;
    if (a.url.trim()) dupCount[k] = (dupCount[k] || 0) + 1;
  });

  const update = (key, patch) => setApis((prev) => prev.map((a) => (a.key === key ? { ...a, ...patch } : a)));
  const remove = (key) => setApis((prev) => (prev.length > 1 ? prev.filter((a) => a.key !== key) : prev));
  const duplicate = (key) =>
    setApis((prev) => {
      const i = prev.findIndex((a) => a.key === key);
      return [...prev.slice(0, i + 1), newApi({ ...prev[i], key: undefined, open: false }), ...prev.slice(i + 1)];
    });

  const active = apis.filter((a) => a.enabled).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-400/25 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200">
        {t('ru.multiHelp')}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
          {t('ru.multiCount', { active, total: apis.length })}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setAllEnabled(true)} className="px-2 py-1 text-xs font-semibold text-blue-600 dark:text-blue-300 hover:underline cursor-pointer">{t('ru.multiAll')}</button>
          <button type="button" onClick={() => setAllEnabled(false)} className="px-2 py-1 text-xs font-semibold text-slate-500 hover:underline cursor-pointer">{t('ru.multiNone')}</button>
          <button
            type="button"
            onClick={() => setAllOpen((o) => !o)}
            aria-expanded={allOpen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" /> {t('ru.multiApplyAll')}
          </button>
          <button
            type="button"
            onClick={() => setApis((prev) => [...prev, newApi({ open: true })])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> {t('ru.multiAdd')}
          </button>
        </div>
      </div>

      {allOpen && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('ru.multiApplyHint')}<InfoTip id="multi_applyAll" /></p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>{t('ru.authLabel')}</label>
              <select value={allAuth} onChange={(e) => setAllAuth(e.target.value)} className={fieldCls}>
                <option value="none">{t('ru.authNone')}</option>
                <option value="bearer">{t('ru.authBearer')}</option>
                <option value="cookie">{t('ru.authCookie')}</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>{allAuth === 'cookie' ? t('ru.multiCookie') : t('ru.multiToken')}</label>
              <input type="text" value={allValue} onChange={(e) => setAllValue(e.target.value)} disabled={allAuth === 'none'} className={`${fieldCls} font-mono disabled:opacity-50`} />
            </div>
            <div>
              <label className={labelCls}>{t('ru.expStatus')}</label>
              <input type="text" value={allStatus} onChange={(e) => setAllStatus(e.target.value)} placeholder="200,201" className={`${fieldCls} font-mono`} />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={applyAll} className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer">{t('ru.multiApplyBtn')}</button>
          </div>
        </div>
      )}

      <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1 -mr-1">
        {apis.map((a, idx) => {
          const hErr = jsonError(a.headersText);
          const pErr = a.method !== 'GET' && a.method !== 'DELETE' ? jsonError(a.payloadText) : null;
          const uProb = urlProblem(a.url);
          const isDup = dupCount[`${a.method} ${a.url.trim()}`] > 1;
          return (
            <div
              key={a.key}
              className={`rounded-xl border p-3 space-y-3 ${a.enabled ? 'border-slate-200 dark:border-white/10' : 'border-slate-200/60 dark:border-white/5 opacity-60'}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="checkbox"
                  checked={a.enabled}
                  onChange={(e) => update(a.key, { enabled: e.target.checked })}
                  title={t('ru.multiEnabled')}
                  aria-label={t('ru.multiEnabled')}
                  className="w-4 h-4"
                />
                <InfoTip id="multi_include" />
                <span className="w-6 h-6 rounded-full bg-blue-600/15 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <select
                  value={a.method}
                  onChange={(e) => update(a.key, { method: e.target.value })}
                  className="rounded-lg border border-slate-300 px-2 py-2 text-sm font-semibold"
                  aria-label={t('ru.multiMethod')}
                >
                  {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <input
                  type="text"
                  value={a.url}
                  onChange={(e) => update(a.key, { url: e.target.value })}
                  placeholder="https://api.example.com/api/users"
                  aria-label="URL"
                  className={`flex-1 min-w-[220px] rounded-lg border px-3 py-2 text-sm font-mono ${a.enabled && a.url.trim() && uProb ? 'border-rose-400' : 'border-slate-300'}`}
                />
                <InfoTip id="requestUrl" />
                <button
                  type="button"
                  onClick={() => update(a.key, { open: !a.open })}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
                  aria-expanded={a.open}
                >
                  {a.open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  {t('ru.multiSettings')}
                  {(a.authMode !== 'none' || hErr || pErr) && <span className={`w-2 h-2 rounded-full ${hErr || pErr ? 'bg-rose-500' : 'bg-blue-500'}`} />}
                </button>
                <button type="button" onClick={() => move(a.key, -1)} disabled={idx === 0} title={t('ru.multiUp')} aria-label={t('ru.multiUp')} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-30 cursor-pointer">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => move(a.key, 1)} disabled={idx === apis.length - 1} title={t('ru.multiDown')} aria-label={t('ru.multiDown')} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-30 cursor-pointer">
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => duplicate(a.key)} title={t('ru.multiDuplicate')} aria-label={t('ru.multiDuplicate')} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer">
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => remove(a.key)}
                  disabled={apis.length <= 1}
                  title={t('ru.multiRemove')}
                  aria-label={t('ru.multiRemove')}
                  className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 disabled:opacity-30 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {(a.name.trim() || a.authMode !== 'none' || (a.enabled && a.url.trim() && uProb) || isDup) && (
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {a.name.trim() && <span className="font-semibold text-slate-700 dark:text-slate-200">{a.name.trim()}</span>}
                  {a.authMode !== 'none' && (
                    <span className="px-2 py-0.5 rounded-full bg-blue-600/15 text-blue-700 dark:text-blue-300 font-semibold">
                      {a.authMode === 'bearer' ? 'Bearer' : 'Cookie'}
                    </span>
                  )}
                  {a.enabled && a.url.trim() && uProb && <span className="text-rose-500 font-semibold">{t('ru.multiUrlBad')}</span>}
                  {isDup && <span className="text-amber-600 dark:text-amber-400 font-semibold">{t('ru.multiDuplicateWarn')}</span>}
                </div>
              )}

              {a.open && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className={labelCls}>{t('ru.multiName')}<InfoTip id="multi_name" /></label>
                    <input type="text" value={a.name} onChange={(e) => update(a.key, { name: e.target.value })} placeholder={t("ru.multiNameHint")} className={fieldCls} />
                  </div>
                  <div>
                    <label className={labelCls}>{t('ru.expStatus')}<InfoTip id="expectedStatus" /></label>
                    <input type="text" value={a.expectedStatus} onChange={(e) => update(a.key, { expectedStatus: e.target.value })} placeholder="200,201" className={`${fieldCls} font-mono`} />
                  </div>
                  <div>
                    <label className={labelCls}>{t('ru.authLabel')}<InfoTip id="auth" /></label>
                    <select value={a.authMode} onChange={(e) => update(a.key, { authMode: e.target.value })} className={fieldCls}>
                      <option value="none">{t('ru.authNone')}</option>
                      <option value="bearer">{t('ru.authBearer')}</option>
                      <option value="cookie">{t('ru.authCookie')}</option>
                    </select>
                  </div>
                  {a.authMode === 'bearer' && (
                    <div>
                      <label className={labelCls}>{t('ru.multiToken')}<InfoTip id="bearer" /></label>
                      <input type="text" value={a.bearerToken} onChange={(e) => update(a.key, { bearerToken: e.target.value })} placeholder="eyJhbGciOi…" className={`${fieldCls} font-mono`} />
                    </div>
                  )}
                  {a.authMode === 'cookie' && (
                    <div>
                      <label className={labelCls}>{t('ru.multiCookie')}<InfoTip id="cookie" /></label>
                      <input type="text" value={a.cookieHeader} onChange={(e) => update(a.key, { cookieHeader: e.target.value })} placeholder="session=abc123" className={`${fieldCls} font-mono`} />
                    </div>
                  )}
                  <div>
                    <label className={labelCls}>{t('ru.multiHeaders')}<InfoTip id="headers" /></label>
                    <textarea value={a.headersText} onChange={(e) => update(a.key, { headersText: e.target.value })} rows={3} placeholder={'{\n  "Accept": "application/json"\n}'} className={`${fieldCls} font-mono text-xs ${hErr ? 'border-rose-400' : ''}`} />
                    {hErr && <p className="text-[11px] text-rose-500 mt-1">{t('ru.multiBadJson')}</p>}
                  </div>
                  {a.method !== 'GET' && a.method !== 'DELETE' && (
                    <div>
                      <label className={labelCls}>{t('ru.multiBody')}<InfoTip id="payload" /></label>
                      <textarea value={a.payloadText} onChange={(e) => update(a.key, { payloadText: e.target.value })} rows={3} placeholder={'{\n  "name": "test"\n}'} className={`${fieldCls} font-mono text-xs ${pErr ? 'border-rose-400' : ''}`} />
                      {pErr && <p className="text-[11px] text-rose-500 mt-1">{t('ru.multiBadJson')}</p>}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 dark:border-white/10 px-3 py-2.5">
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('ru.multiGap')}<InfoTip id="multi_gap" /></label>
        <input
          type="number"
          min="0"
          step="100"
          value={gapMs}
          onChange={(e) => setGapMs(e.target.value)}
          className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
        />
        <span className="text-[11px] text-slate-500 dark:text-slate-400">{t('ru.multiGapHint')}</span>
      </div>
    </div>
  );
}
