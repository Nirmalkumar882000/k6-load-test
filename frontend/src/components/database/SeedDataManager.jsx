import React, { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '../InfoTip.jsx';
import {
  Users, Upload, Download, Database, Trash2, CheckCircle2, AlertTriangle,
  RefreshCw, ShieldAlert, History
} from 'lucide-react';

const PRESET_COUNTS = [100, 500, 1000, 5000, 10000];

export default function SeedDataManager({
  section,
  selectedDb,
  activeConnId,
  directConfig,
  usersData,
  onUsersRefresh,
  onToast,
}) {
  const { t } = useTranslation();
  const [count, setCount] = useState(1000);
  const [customMode, setCustomMode] = useState(false);
  const [batchSize, setBatchSize] = useState(250);
  const [testRunId, setTestRunId] = useState(() => `run_${Date.now()}`);
  const [seeding, setSeeding] = useState(false);
  const [seedResult, setSeedResult] = useState(null);

  const [cleanupRunId, setCleanupRunId] = useState('');
  const [previewCount, setPreviewCount] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [cleanupExecuting, setCleanupExecuting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cleanupHistory, setCleanupHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const fileInputRef = useRef(null);

  const buildTargetPayload = () => {
    if (activeConnId) return { connectionId: activeConnId };
    return { directConfig };
  };

  const handleSeedToDb = async () => {
    const runId = testRunId.trim() || `run_${Date.now()}`;
    setTestRunId(runId);
    setSeeding(true);
    setSeedResult(null);
    try {
      const res = await fetch('/api/multidb/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildTargetPayload(),
          count: Number(count) || 1000,
          batchSize: Number(batchSize) || 250,
          testRunId: runId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast?.('error', data.error || t('multidb.seedFailed'));
        return;
      }
      setSeedResult(data);
      setCleanupRunId(data.testRunId);
      onToast?.('success', `${t('multidb.seededCount')}: ${data.inserted} (${data.testRunId})`);
    } catch (err) {
      onToast?.('error', err.message);
    } finally {
      setSeeding(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await fetch('/api/multidb/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildTargetPayload(),
          count: Number(count) || 1000,
          testRunId: testRunId.trim() || `run_${Date.now()}`,
          exportCsvOnly: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.csv) {
        onToast?.('error', data.error || t('multidb.exportFailed'));
        return;
      }
      const blob = new Blob([data.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `k6-users-${data.count}-${data.testRunId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onToast?.('success', `${t('multidb.csvDownloaded')} (${data.count})`);
    } catch (err) {
      onToast?.('error', err.message);
    }
  };

  const handleGenerateLocalCsv = async () => {
    try {
      const res = await fetch('/api/users/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: Number(count) || 1000 }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast?.('error', data.error || t('database.generateFailed'));
        return;
      }
      onToast?.('success', `${t('database.generatedAccounts', { count: data.count })}`);
      onUsersRefresh?.();
    } catch (err) {
      onToast?.('error', err.message);
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const csvText = await file.text();
      const res = await fetch('/api/users/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast?.('error', data.error || t('database.uploadFailed'));
        return;
      }
      onToast?.('success', `${t('database.uploadedAccounts', { count: data.count })}`);
      onUsersRefresh?.();
    } catch (err) {
      onToast?.('error', err.message);
    } finally {
      e.target.value = '';
    }
  };

  const handlePreviewCleanup = async () => {
    setPreviewLoading(true);
    setPreviewCount(null);
    setConfirmOpen(false);
    try {
      const res = await fetch('/api/multidb/cleanup/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildTargetPayload(),
          testRunId: cleanupRunId.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast?.('error', data.error || t('multidb.cleanupPreviewFailed'));
        return;
      }
      setPreviewCount(data.affectedCount);
    } catch (err) {
      onToast?.('error', err.message);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleExecuteCleanup = async () => {
    setCleanupExecuting(true);
    try {
      const res = await fetch('/api/multidb/cleanup/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...buildTargetPayload(),
          testRunId: cleanupRunId.trim() || undefined,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        onToast?.('error', data.error || t('multidb.cleanupFailed'));
        return;
      }
      setConfirmOpen(false);
      setPreviewCount(0);
      onToast?.('success', `${t('multidb.cleanedRecords')}: ${data.deletedCount}`);
      loadCleanupHistory();
    } catch (err) {
      onToast?.('error', err.message);
    } finally {
      setCleanupExecuting(false);
    }
  };

  const loadCleanupHistory = async () => {
    try {
      const res = await fetch('/api/multidb/cleanup/history');
      const data = await res.json();
      if (res.ok) setCleanupHistory(data.history || []);
    } catch {
      // ignore
    }
  };

  const sectionCls = (id) => (!section || section === id ? 'space-y-6' : 'hidden');

  return (
    <div className="space-y-6">
      {/* Synthetic Data Generator & Seeder */}

        <div className={sectionCls('seed')}>
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-500 dark:text-indigo-400 flex items-center justify-center">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('multidb.seedManager')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('multidb.seedSubtitle', { db: selectedDb.toUpperCase() })}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10">
              kanchi_k6_test_users
            </span>
          </div>

          {/* Preset Count Chips */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
              {t('multidb.recordCount')}<InfoTip id="db_recordCount" />
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_COUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => { setCustomMode(false); setCount(preset); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                    !customMode && Number(count) === preset
                      ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                      : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-indigo-400'
                  }`}
                >
                  {preset.toLocaleString()}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCustomMode(true)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                  customMode
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:border-indigo-400'
                }`}
              >
                {t('multidb.custom')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('multidb.userCountInput')}<InfoTip id="db_userCount" />
              </label>
              <input
                type="number"
                min={1}
                max={100000}
                value={count}
                onChange={(e) => { setCustomMode(true); setCount(e.target.value); }}
                className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#0c1a40] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('multidb.batchSize')}<InfoTip id="db_batchSize" />
              </label>
              <input
                type="number"
                min={10}
                max={2000}
                value={batchSize}
                onChange={(e) => setBatchSize(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#0c1a40] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t('multidb.testRunId')}<InfoTip id="db_testRunId" />
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={testRunId}
                  onChange={(e) => setTestRunId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#0c1a40] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setTestRunId(`run_${Date.now()}`)}
                  title={t('multidb.newRunId')}
                  className="px-2.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:text-indigo-500 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedToDb}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <Database className="w-4 h-4" />
              {seeding ? t('multidb.seeding') : t('multidb.seedToDb')}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-white/10 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {t('multidb.exportCsv')}
            </button>
            <button
              type="button"
              onClick={handleGenerateLocalCsv}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25 cursor-pointer"
            >
              <Users className="w-4 h-4" />
              {t('database.generateCsv')}
            </button>
          </div>

          {seedResult && (
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5 text-xs">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-slate-700 dark:text-slate-200">
                <p className="font-semibold">
                  {t('multidb.seededCount')}: {seedResult.inserted.toLocaleString()} ({seedResult.durationMs} ms)
                </p>
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {t('da.targetRunId', { defaultValue: 'Target: {{target}} • Run ID: {{id}}', target: seedResult.target, id: seedResult.testRunId })}
                </p>
              </div>
            </div>
          )}
        </div>
        </div>
        <div className={sectionCls('cleanup')}>
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-500" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('multidb.cleanupManager')}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => { setShowHistory((v) => !v); if (!showHistory) loadCleanupHistory(); }}
                className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                {t('multidb.cleanupHistory')}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('multidb.cleanupDesc')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder={t('multidb.cleanupRunIdPlaceholder')}
                value={cleanupRunId}
                onChange={(e) => setCleanupRunId(e.target.value)}
                className="flex-1 min-w-[180px] px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-[#0c1a40] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
              <InfoTip id="db_cleanupRunId" />
              <button
                type="button"
                disabled={previewLoading}
                onClick={handlePreviewCleanup}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 cursor-pointer"
              >
                {previewLoading ? t('multidb.checking') : t('multidb.previewCleanup')}
              </button>
            </div>

            {previewCount !== null && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    {t('multidb.affectedRecords')}: <strong className="font-mono">{previewCount.toLocaleString()}</strong>
                  </span>
                  {previewCount > 0 && !confirmOpen && (
                    <button
                      type="button"
                      onClick={() => setConfirmOpen(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t('multidb.deleteSynthetic')}
                    </button>
                  )}
                </div>
                {confirmOpen && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-500/20 text-xs">
                    <span className="text-rose-700 dark:text-rose-200 font-medium">
                      {t('multidb.confirmCleanupPrompt', { count: previewCount.toLocaleString() })}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmOpen(false)}
                        className="px-3 py-1 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {t('multidb.cancel')}
                      </button>
                      <button
                        type="button"
                        disabled={cleanupExecuting}
                        onClick={handleExecuteCleanup}
                        className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
                      >
                        {cleanupExecuting ? t('multidb.deleting') : t('multidb.confirmCleanup')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {showHistory && (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
                {cleanupHistory.length === 0 ? (
                  <p className="p-3 text-xs text-slate-500 dark:text-slate-400">{t('multidb.noCleanupHistory')}</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 dark:divide-white/5 text-xs">
                    {cleanupHistory.slice(0, 10).map((item) => (
                      <div key={item.id} className="px-3 py-2 flex items-center justify-between bg-slate-50/50 dark:bg-white/[0.02]">
                        <div>
                          <span className="font-semibold uppercase text-indigo-600 dark:text-indigo-400 mr-2">{item.dbType}</span>
                          <span className="font-mono text-slate-600 dark:text-slate-300">{item.testRunId}</span>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-rose-600 dark:text-rose-400">-{item.deletedCount}</span>
                          <span className="text-[10px] text-slate-400 ml-2">{new Date(item.cleanedAt).toLocaleString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        </div>
        <div className={sectionCls('csv')}>
        <div className="glass-card rounded-2xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-500 dark:text-purple-400 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t('database.csvTitle', { count: usersData?.count || 0 })}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  data/users.csv ({t('multidb.k6LoadInput')})
                </p>
              </div>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {t('database.uploadCsv')}
              </button>
              <InfoTip id="db_csvUpload" />
            </div>
          </div>

          <div className="flex-1 overflow-auto max-h-[380px] rounded-xl border border-slate-200 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400 sticky top-0">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">{t('database.colUsername')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('database.colEmail')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('database.colMobile')}</th>
                  <th className="px-3 py-2.5 font-semibold">{t('database.colRole')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/5">
                {(usersData?.preview || []).map((u, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                    <td className="px-3 py-2 font-mono text-slate-800 dark:text-slate-200">{u.username}</td>
                    <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">{u.email}</td>
                    <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">{u.mobile}</td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">
                        {u.role}
                      </span>
                    </td>
                  </tr>
                ))}
                {(!usersData?.preview || usersData.preview.length === 0) && (
                  <tr>
                    <td colSpan={4} className="px-3 py-8 text-center text-slate-400">
                      {t('multidb.noCsvPreview')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        </div>
    </div>
  );
}
