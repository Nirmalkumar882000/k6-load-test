import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '../InfoTip.jsx';
import {
  Play, Gauge, BarChart3, AlertCircle, CheckCircle2, Clock
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid
} from 'recharts';

export default function DatabaseTestResults({
  selectedDb,
  activeConnId,
  directConfig,
  onToast,
}) {
  const { t } = useTranslation();
  const [concurrentUsers, setConcurrentUsers] = useState(10);
  const [iterations, setIterations] = useState(5);
  const [batchSize, setBatchSize] = useState(50);
  const [running, setRunning] = useState(false);
  const [latestRun, setLatestRun] = useState(null);
  const [history, setHistory] = useState([]);

  const loadHistory = async () => {
    try {
      const res = await fetch('/api/multidb/benchmark/history');
      const data = await res.json();
      if (res.ok && Array.isArray(data.runs)) {
        setHistory(data.runs);
        if (!latestRun && data.runs.length > 0) {
          setLatestRun(data.runs[0]);
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleRunBenchmark = async () => {
    setRunning(true);
    try {
      const payload = {
        ...(activeConnId ? { connectionId: activeConnId } : { directConfig }),
        concurrentUsers: Number(concurrentUsers) || 10,
        iterations: Number(iterations) || 5,
        batchSize: Number(batchSize) || 50,
      };
      const res = await fetch('/api/multidb/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        onToast?.('error', data.error || t('multidb.benchmarkFailed'));
        return;
      }
      setLatestRun(data);
      setHistory((prev) => [data, ...prev].slice(0, 30));
      onToast?.('success', `${t('multidb.benchmarkComplete')} (${data.throughputOpsPerSec} ops/s)`);
    } catch (err) {
      onToast?.('error', err.message);
    } finally {
      setRunning(false);
    }
  };

  // Build comparison dataset: latest run per dbType
  const comparisonMap = new Map();
  for (const run of history) {
    if (!comparisonMap.has(run.dbType)) {
      comparisonMap.set(run.dbType, run);
    }
  }
  const comparisonChartData = Array.from(comparisonMap.values()).map((r) => ({
    db: r.dbType.toUpperCase(),
    avgMs: r.overallLatency?.avgMs ?? 0,
    p95Ms: r.overallLatency?.p95Ms ?? 0,
    throughput: r.throughputOpsPerSec ?? 0,
    connMs: r.connectionLatencyMs ?? 0,
  }));

  return (
    <div className="space-y-6">
      {/* Benchmark Runner */}
      <div className="glass-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-500 dark:text-blue-400 flex items-center justify-center">
              <Gauge className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('multidb.perfTesting')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('multidb.perfSubtitle', { db: selectedDb.toUpperCase() })}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={running}
            onClick={handleRunBenchmark}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-md shadow-indigo-500/20 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            {running ? t('multidb.runningBenchmark') : t('multidb.runBenchmark')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('multidb.concurrentConns')} (1–200)<InfoTip id="db_concurrentConns" />
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={concurrentUsers}
              onChange={(e) => setConcurrentUsers(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#0c1a40] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('multidb.iterationsPerVu')} (1–100)<InfoTip id="db_iterations" />
            </label>
            <input
              type="number"
              min={1}
              max={100}
              value={iterations}
              onChange={(e) => setIterations(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#0c1a40] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {t('multidb.bulkBatchSize')} (10–1000)<InfoTip id="db_bulkBatch" />
            </label>
            <input
              type="number"
              min={10}
              max={1000}
              value={batchSize}
              onChange={(e) => setBatchSize(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-[#0c1a40] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        {/* Latest Benchmark Summary */}
        {latestRun && (
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('multidb.engine')}</p>
                <p className="text-sm font-bold uppercase text-indigo-600 dark:text-indigo-400 mt-0.5">{latestRun.dbType}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('multidb.connLatency')}</p>
                <p className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">{latestRun.connectionLatencyMs} ms</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('multidb.throughput')}</p>
                <p className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">{latestRun.throughputOpsPerSec} ops/s</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('da.avgP95', { defaultValue: 'Avg / P95' })}</p>
                <p className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                  {latestRun.overallLatency?.avgMs} / {latestRun.overallLatency?.p95Ms} ms
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('multidb.totalOps')}</p>
                <p className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">{latestRun.totalOps}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('results.errorRate')}</p>
                <p className={`text-sm font-bold font-mono mt-0.5 ${latestRun.errorRatePercent > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                  {latestRun.errorRatePercent}%
                </p>
              </div>
            </div>

            {/* Operation Latency Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">{t('multidb.operation')}</th>
                    <th className="px-3 py-2.5 font-semibold">{t('da.count', { defaultValue: 'Count' })}</th>
                    <th className="px-3 py-2.5 font-semibold">Avg (ms)</th>
                    <th className="px-3 py-2.5 font-semibold">P50 (ms)</th>
                    <th className="px-3 py-2.5 font-semibold">P90 (ms)</th>
                    <th className="px-3 py-2.5 font-semibold">P95 (ms)</th>
                    <th className="px-3 py-2.5 font-semibold">P99 (ms)</th>
                    <th className="px-3 py-2.5 font-semibold">Max (ms)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/5">
                  {Object.entries(latestRun.operations || {}).map(([op, stats]) => (
                    <tr key={op} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                      <td className="px-3 py-2 font-mono font-bold uppercase text-indigo-600 dark:text-indigo-400">{op}</td>
                      <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">{stats.count}</td>
                      <td className="px-3 py-2 font-mono text-slate-900 dark:text-white">{stats.avgMs}</td>
                      <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">{stats.p50Ms}</td>
                      <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">{stats.p90Ms}</td>
                      <td className="px-3 py-2 font-mono font-semibold text-amber-600 dark:text-amber-400">{stats.p95Ms}</td>
                      <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">{stats.p99Ms}</td>
                      <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">{stats.maxMs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Multi-Database Comparison Chart */}
      <div className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-purple-500" />
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {t('multidb.comparisonTitle')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('multidb.comparisonSubtitle')}
              </p>
            </div>
          </div>
        </div>

        {comparisonChartData.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            {t('multidb.noBenchmarksYet')}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="h-64">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                {t('multidb.latencyComparisonMs')}
              </p>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="db" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: 'rgba(255,255,255,0.1)',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="avgMs" name="Avg (ms)" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="p95Ms" name="P95 (ms)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="h-64">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                {t('multidb.throughputComparison')}
              </p>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={comparisonChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="db" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: 'rgba(255,255,255,0.1)',
                      borderRadius: '10px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="throughput" name={t('da.opsPerSec', { defaultValue: 'Ops / Sec' })} fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
