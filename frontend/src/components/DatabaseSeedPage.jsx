import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, AlertCircle, Plug, Database, Users, ShieldAlert, Activity } from 'lucide-react';
import { DatabaseSelector } from './database/DatabaseSelector.jsx';
import { ConnectionForm } from './database/ConnectionForm.jsx';
import { ConnectionStatus } from './database/ConnectionStatus.jsx';
import { DatabaseMetrics } from './database/DatabaseMetrics.jsx';
import SeedDataManager from './database/SeedDataManager.jsx';
import DatabaseTestResults from './database/DatabaseTestResults.jsx';

const DEFAULT_FORM = {
  id: '',
  name: '',
  type: 'postgres',
  host: 'localhost',
  port: 5432,
  database: 'k6_load_test',
  username: 'postgres_monitor',
  password: '',
  ssl: false,
  uri: '',
  authSource: 'admin',
  tls: false,
};

export function DatabaseSeedPage({ configs, onRefreshConfigs }) {
  const { t } = useTranslation();
  const [dbTab, setDbTab] = useState('connection');
  const [form, setForm] = useState(DEFAULT_FORM);
  const [savedConnections, setSavedConnections] = useState([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState('');
  const [connResult, setConnResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 5000);
  };

  const fetchSavedConnections = async () => {
    try {
      const res = await fetch('/api/multidb/connections');
      const data = await res.json();
      if (res.ok && Array.isArray(data.connections)) {
        setSavedConnections(data.connections);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchSavedConnections();
  }, []);

  const handleSelectEngine = (type, defaultPort) => {
    setSelectedConnectionId('');
    setConnResult(null);
    setForm((prev) => ({
      ...prev,
      id: '',
      type,
      port: defaultPort,
      database: type === 'mongodb' ? 'k6_load_test' : prev.database || 'k6_load_test',
      username: type === 'postgres' ? 'postgres_monitor' : type === 'mongodb' ? '' : 'root',
      password: '',
      uri: '',
    }));
  };

  const handleTestConnection = async () => {
    setBusy(true);
    setConnResult(null);
    try {
      const payload = selectedConnectionId
        ? { connectionId: selectedConnectionId }
        : { directConfig: form };
      const res = await fetch('/api/multidb/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setConnResult(data);
      if (data.connected) {
        showToast('success', t('da.connectedMs', { defaultValue: '{{type}} connected ({{ms}} ms)', type: data.type.toUpperCase(), ms: data.latencyMs }));
      } else {
        showToast('error', data.error || t('multidb.connectionFailed'));
      }
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConnection = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/multidb/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast('error', data.error || t('multidb.saveFailed'));
        return;
      }
      await fetchSavedConnections();
      setSelectedConnectionId(data.connection.id);
      setForm((prev) => ({ ...prev, id: data.connection.id, password: '', uri: '' }));
      showToast('success', `${t('multidb.connectionSaved')}: ${data.connection.name}`);
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSelectSaved = (conn) => {
    setSelectedConnectionId(conn.id);
    setConnResult(null);
    setForm((prev) => ({
      ...prev,
      id: conn.id,
      name: conn.name,
      type: conn.type,
      host: conn.host || 'localhost',
      port: conn.port || 5432,
      database: conn.database || '',
      username: conn.username || '',
      password: '',
      ssl: !!conn.ssl,
      uri: '',
      authSource: conn.authSource || 'admin',
      tls: !!conn.tls,
    }));
  };

  const handleEditSaved = (conn) => {
    handleSelectSaved(conn);
    showToast('success', `${t('multidb.editingConnection')}: ${conn.name}`);
  };

  const handleDeleteSaved = async (id) => {
    try {
      const res = await fetch(`/api/multidb/connections/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast('error', data.error || t('multidb.deleteFailed'));
        return;
      }
      if (selectedConnectionId === id) {
        setSelectedConnectionId('');
        setConnResult(null);
      }
      await fetchSavedConnections();
      showToast('success', t('multidb.connectionDeleted'));
    } catch (err) {
      showToast('error', err.message);
    }
  };

  const handleReconnectSaved = async (id) => {
    setSelectedConnectionId(id);
    setBusy(true);
    try {
      const res = await fetch('/api/multidb/reconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: id }),
      });
      const data = await res.json();
      setConnResult(data);
      if (data.connected) {
        showToast('success', t('da.reconnectedMs', { defaultValue: '{{type}} reconnected ({{ms}} ms)', type: data.type.toUpperCase(), ms: data.latencyMs }));
      } else {
        showToast('error', data.error || t('multidb.connectionFailed'));
      }
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setBusy(false);
    }
  };

  const usersData = {
    count: configs?.usersCount || 0,
    preview: configs?.usersPreview || [],
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-xs font-semibold backdrop-blur-md ${
            toast.type === 'error'
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
              : 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* 1. Database Engine Selector */}
      <DatabaseSelector selectedType={form.type} onSelect={handleSelectEngine} />

      <div
        role="tablist"
        aria-label={t('da.tabsLabel', { defaultValue: 'Database sections' })}
        className="flex flex-wrap gap-1.5 p-1.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.03]"
      >
        {[
          { id: 'connection', label: t('da.tabConnection', { defaultValue: 'Connection' }), hint: t('da.tabConnectionHint', { defaultValue: 'Connect & test' }), Icon: Plug },
          { id: 'seed', label: t('da.tabSeed', { defaultValue: 'Test Data' }), hint: t('da.tabSeedHint', { defaultValue: 'Create records' }), Icon: Database },
          { id: 'csv', label: t('da.tabCsv', { defaultValue: 'Test Users (CSV)' }), hint: t('da.tabCsvHint', { defaultValue: 'Users for k6' }), Icon: Users },
          { id: 'cleanup', label: t('da.tabCleanup', { defaultValue: 'Cleanup' }), hint: t('da.tabCleanupHint', { defaultValue: 'Remove test data' }), Icon: ShieldAlert },
          { id: 'perf', label: t('da.tabPerf', { defaultValue: 'DB Performance' }), hint: t('da.tabPerfHint', { defaultValue: 'Benchmark & compare' }), Icon: Activity },
        ].map(({ id, label, hint, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={dbTab === id}
            onClick={() => setDbTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              dbTab === id
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span className="text-left leading-tight">
              {label}
              <span className={`block text-[10px] font-normal ${dbTab === id ? 'text-blue-100' : 'text-slate-400'}`}>{hint}</span>
            </span>
          </button>
        ))}
      </div>

      {/* 2. Connection Config + Status & Metrics */}
      <div className={`grid grid-cols-1 xl:grid-cols-12 gap-6 items-start ${dbTab === 'connection' ? '' : 'hidden'}`}>
        <div className="xl:col-span-7">
          <ConnectionForm
            form={form}
            onChange={(next) => {
              setForm(next);
              if (selectedConnectionId && (next.password || next.uri)) {
                setSelectedConnectionId('');
              }
            }}
            onTest={handleTestConnection}
            onSave={handleSaveConnection}
            savedConnections={savedConnections}
            selectedConnectionId={selectedConnectionId}
            onSelectSaved={handleSelectSaved}
            onEditSaved={handleEditSaved}
            onDeleteSaved={handleDeleteSaved}
            onReconnectSaved={handleReconnectSaved}
            busy={busy}
          />
        </div>

        <div className="xl:col-span-5 space-y-5">
          <ConnectionStatus result={connResult} />
          <DatabaseMetrics metrics={connResult?.metrics} />
          {!connResult && (
            <div className="glass-card rounded-2xl p-6 text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p className="font-bold text-slate-800 dark:text-slate-200">{t('multidb.securityTitle')}</p>
              <p>{t('multidb.securityNote')}</p>
            </div>
          )}
        </div>
      </div>

      {/* 3. Synthetic Data Generator, 1000-User CSV & Safe Cleanup */}
      <SeedDataManager
        section={['seed', 'csv', 'cleanup'].includes(dbTab) ? dbTab : 'none'}
        selectedDb={form.type}
        activeConnId={selectedConnectionId}
        directConfig={form}
        usersData={usersData}
        onUsersRefresh={onRefreshConfigs}
        onToast={showToast}
      />

      {/* 4. Multi-Database Performance Testing & Comparison */}
      <div className={dbTab === 'perf' ? '' : 'hidden'}>
        <DatabaseTestResults
          selectedDb={form.type}
          activeConnId={selectedConnectionId}
          directConfig={form}
          onToast={showToast}
        />
      </div>
    </div>
  );
}
