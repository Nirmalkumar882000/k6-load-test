import React from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '../InfoTip.jsx';
import { CheckCircle2, Save, Trash2, RefreshCw, Edit3 } from 'lucide-react';

export function ConnectionForm({
  form,
  onChange,
  onTest,
  onSave,
  savedConnections,
  selectedConnectionId,
  onSelectSaved,
  onEditSaved,
  onDeleteSaved,
  onReconnectSaved,
  busy,
}) {
  const { t } = useTranslation();
  const isMongo = form.type === 'mongodb';

  const setField = (k, v) => onChange({ ...form, [k]: v });

  return (
    <div className="glass-card rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800 pb-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          {t('multidb.connectionConfig')} ({form.type.toUpperCase()})
        </h3>
        <span className="inline-flex items-center">
        <input
          type="text"
          value={form.name || ''}
          onChange={(e) => setField('name', e.target.value)}
          placeholder={t('multidb.connNamePlaceholder')}
          className="rounded-lg border px-3 py-1.5 text-xs w-52"
        />
        <InfoTip id="db_connName" />
        </span>
      </div>

      {isMongo && (
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            {t('multidb.mongoUri')}<InfoTip id="db_mongoUri" />
          </label>
          <input
            type="text"
            value={form.uri || ''}
            onChange={(e) => setField('uri', e.target.value)}
            placeholder="mongodb://localhost:27017/k6_load_test or mongodb+srv://..."
            className="w-full rounded-lg border px-3 py-2 text-xs font-mono"
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('database.host')}<InfoTip id="db_host" /></label>
          <input value={form.host || ''} onChange={(e) => setField('host', e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('database.port')}<InfoTip id="db_port" /></label>
          <input type="number" value={form.port || ''} onChange={(e) => setField('port', e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('database.database')}<InfoTip id="db_database" /></label>
          <input value={form.database || ''} onChange={(e) => setField('database', e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('database.username')}<InfoTip id="db_username" /></label>
          <input value={form.username || ''} onChange={(e) => setField('username', e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('database.passwordLabel')}<InfoTip id="db_password" /></label>
          <input
            type="password"
            value={form.password || ''}
            onChange={(e) => setField('password', e.target.value)}
            placeholder={t('database.passwordPlaceholder')}
            className="w-full rounded-lg border px-3 py-2 text-sm"
          />
        </div>
        {isMongo ? (
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">{t('multidb.authDb')}<InfoTip id="db_authDb" /></label>
            <input value={form.authSource || 'admin'} onChange={(e) => setField('authSource', e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm" />
          </div>
        ) : (
          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" checked={Boolean(form.ssl)} onChange={(e) => setField('ssl', e.target.checked)} className="rounded" />
              {t('multidb.enableSsl')}<InfoTip id="db_ssl" />
            </label>
          </div>
        )}
      </div>

      {isMongo && (
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" checked={Boolean(form.tls)} onChange={(e) => setField('tls', e.target.checked)} className="rounded" />
          {t('multidb.enableTls')}<InfoTip id="db_tls" />
        </label>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={onTest} disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-[#18295a] text-white text-xs font-semibold hover:bg-slate-800">
          <CheckCircle2 className="w-3.5 h-3.5" /> {t('database.testConnection')}
        </button>
        <button type="button" onClick={onSave} disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-semibold shadow-md shadow-indigo-500/20">
          <Save className="w-3.5 h-3.5" /> {t('multidb.saveConnection')}
        </button>
      </div>

      {/* Saved Connections */}
      {savedConnections.length > 0 && (
        <div className="pt-4 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
          <div className="text-xs font-bold uppercase text-slate-500 dark:text-slate-400">{t('multidb.savedConnections')}<InfoTip id="db_savedConnections" /></div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {savedConnections.map((c) => (
              <div
                key={c.id}
                onClick={() => onSelectSaved(c)}
                className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs cursor-pointer transition ${
                  selectedConnectionId === c.id
                    ? 'border-indigo-500 bg-indigo-500/10'
                    : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white truncate">{c.name}</div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {c.type.toUpperCase()} &bull; {c.host || 'URI'}:{c.port || '-'} / {c.database}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button type="button" onClick={() => onReconnectSaved(c.id)} title={t('da.reconnect', { defaultValue: 'Reconnect' })} className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-emerald-500">
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => onEditSaved(c)} title={t('da.edit', { defaultValue: 'Edit' })} className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-indigo-500">
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => onDeleteSaved(c.id)} title={t('da.delete', { defaultValue: 'Delete' })} className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-rose-500">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
