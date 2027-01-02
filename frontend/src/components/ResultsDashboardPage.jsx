import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
} from 'recharts';
import {
  Printer,
  Download,
  AlertTriangle,
  CheckCircle2,
  Box,
  Zap,
  Trophy,
  Activity,
  Gauge,
  Users,
  XCircle,
  MinusCircle,
  LayoutGrid,
  BarChart3,
  Timer,
  Server,
  Lightbulb,
} from 'lucide-react';
import { StatusBadge } from './StatusBadge.jsx';
import { InfoTip } from './InfoTip.jsx';

// "Throughput FAIL: Expected >= 9 RPS ..." -> { name, status, detail }
function parseVerdictReason(reason) {
  const m = String(reason).match(/^(.*?)\s+(PASS|FAIL|WARNING|NOT COLLECTED)\s*:\s*([\s\S]*)$/i);
  if (!m) return null;
  return { name: m[1], status: m[2].toUpperCase(), detail: m[3] };
}

const REASON_STYLE = {
  PASS: { Icon: CheckCircle2, cls: 'text-emerald-500' },
  FAIL: { Icon: XCircle, cls: 'text-rose-500' },
  WARNING: { Icon: AlertTriangle, cls: 'text-amber-500' },
  'NOT COLLECTED': { Icon: MinusCircle, cls: 'text-slate-400' },
};

const KPI_BORDER = { PASS: '#10b981', FAIL: '#f43f5e', WARNING: '#f59e0b' };

export function ResultsDashboardPage({ report, darkMode = true, onStartTest = null }) {
  const { t, i18n } = useTranslation();
  const numFmt = new Intl.NumberFormat(i18n.language || 'en');
  const [userFilter, setUserFilter] = useState('ALL');
  const [userSearch, setUserSearch] = useState('');
  const [resultTab, setResultTab] = useState('overview');
  const [chartView, setChartView] = useState('all');

  if (!report) {
    return (
      <div className="glass-card rounded-2xl p-12 text-center text-slate-500 dark:text-slate-400 space-y-4">
        <div>{t('results.noReport')}</div>
        {onStartTest && (
          <button
            type="button"
            onClick={onStartTest}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white shadow"
          >
            {t('re.goRunner')}
          </button>
        )}
      </div>
    );
  }

  const ti = report.testInfo || {};
  const tp = report.throughput || {};
  const cc = report.concurrency || {};
  const rt = report.responseTime || {};
  const st = report.statusCodes || {};
  const db = report.database || {};
  const inf = report.infrastructure || {};
  const v = report.verdict || {};
  const tg = report.targets || {};
  const us = report.userSummary || {
    collected: false,
    credentialMode: 'NOT_COLLECTED',
    uniqueUsersTested: 0,
    usersPassed: 0,
    usersFailed: 0,
    userSuccessRatePct: 0,
    userFailureRatePct: 0,
    users: [],
  };


  const filteredUsers = (us.users || []).filter((u) => {
    if (userFilter === 'PASS' && u.failCount > 0) return false;
    if (userFilter === 'FAIL' && u.failCount === 0) return false;
    if (userSearch.trim() && !String(u.account).toLowerCase().includes(userSearch.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  const credentialModeLabel =
    us.credentialMode === 'SINGLE_USER_MULTI_REQUEST'
      ? t('results.modeSingleUserMultiReq')
      : us.credentialMode === 'MULTI_USER'
      ? t('results.modeMultiUser', { count: us.uniqueUsersTested })
      : us.credentialMode === 'SINGLE_USER'
      ? t('results.modeSingleUser')
      : t('results.notCollected');

  const k6Series = (report.timeSeries?.k6 || []).map((p) => ({
    time: `${p.secOffset}s`,
    vus: p.vus,
    concurrentReqs: p.concurrentReqs,
    rps: p.rps,
    successRps: p.successRps,
    failedRps: p.failedRps,
    avgDurationMs: p.avgDurationMs,
    p95DurationMs: p.p95DurationMs,
  }));

  const statusBars = [
    { name: '200', count: st.http200 || 0 },
    { name: '201', count: st.http201 || 0 },
    { name: '400', count: st.http400 || 0 },
    { name: '401', count: st.http401 || 0 },
    { name: '403', count: st.http403 || 0 },
    { name: '404', count: st.http404 || 0 },
    { name: '429', count: st.http429 || 0 },
    { name: '5xx', count: (st.http500 || 0) + (st.http502 || 0) + (st.http503 || 0) },
  ];

  const fastSlowRows = report.fastSlowAnalysis || [];
  const gridStroke = darkMode ? '#1e293b' : '#e2e8f0';
  const axisColor = darkMode ? '#94a3b8' : '#64748b';
  const tooltipStyle = darkMode
    ? { backgroundColor: '#0f172a', borderColor: '#312e81', color: '#f8fafc', borderRadius: '10px', fontSize: '12px' }
    : { backgroundColor: '#ffffff', borderColor: '#e2e8f0', color: '#0f172a', borderRadius: '10px', fontSize: '12px' };

  const kpiCards = [
    { k: t('results.totalRequests'), v: numFmt.format(tp.totalRequests || 0), accent: 'text-indigo-500 bg-indigo-500/10 border-indigo-500/20', Icon: Box },
    { k: t('results.successRate'), v: `${tp.successRatePercent}%`, accent: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20', Icon: CheckCircle2, status: v.errorRateStatus },
    { k: t('results.actualRps'), v: `${tp.actualRps} RPS`, accent: 'text-amber-500 bg-amber-500/10 border-amber-500/20', Icon: Zap, status: v.throughputStatus },
    { k: t('results.successfulRps'), v: `${tp.successfulRps} RPS`, accent: 'text-sky-500 bg-sky-500/10 border-sky-500/20', Icon: Trophy },
    { k: t('results.avgResponse'), v: `${rt.avgMs} ms`, accent: 'text-blue-500 bg-blue-500/10 border-blue-500/20', Icon: Activity },
    { k: t('results.p95Latency'), v: `${rt.p95Ms} ms`, accent: 'text-teal-500 bg-teal-500/10 border-teal-500/20', Icon: Gauge, status: v.responseTimeStatus },
    { k: t('results.peakVus'), v: `${cc.peakActiveVUs} / ${cc.peakConcurrentReqs}`, accent: 'text-purple-500 bg-purple-500/10 border-purple-500/20', Icon: Users, status: v.concurrencyStatus },
    { k: t('results.errorRate'), v: `${tp.errorRatePercent}%`, accent: 'text-rose-500 bg-rose-500/10 border-rose-500/20', Icon: AlertTriangle, status: v.errorRateStatus },
  ];

  const translatedVerdict = t(`status.${String(v.overallResult || '').toUpperCase()}`, { defaultValue: v.overallResult });

  const hasRateLimit = Boolean(report.rateLimitAnalysis);
  const showChart = (id) => (chartView === 'all' || chartView === id ? '' : 'hidden print:block');
  const resultTabs = [
    { id: 'overview', label: t('results.tabOverview', { defaultValue: 'Overview' }), Icon: LayoutGrid },
    { id: 'charts', label: t('results.tabCharts', { defaultValue: 'Charts' }), Icon: BarChart3 },
    { id: 'users', label: t('results.tabUsers', { defaultValue: 'Users' }), Icon: Users, dot: us.usersFailed > 0 ? 'bg-rose-500' : null },
    { id: 'requests', label: t('results.tabRequests', { defaultValue: 'Requests & Timing' }), Icon: Timer },
    ...(hasRateLimit ? [{ id: 'ratelimit', label: t('results.tabRateLimit', { defaultValue: 'Rate Limit' }), Icon: Gauge, dot: report.rateLimitAnalysis.total429 > 0 ? 'bg-amber-500' : null }] : []),
    { id: 'infra', label: t('results.tabInfra', { defaultValue: 'Infra & DB' }), Icon: Server },
    { id: 'insights', label: t('results.tabInsights', { defaultValue: 'Insights' }), Icon: Lightbulb, dot: (v.bottlenecks || []).length > 0 ? 'bg-rose-500' : null },
  ];
  // Inactive panels stay mounted (charts keep their size, and the PDF export still prints everything)
  // but are moved off-screen on the page.
  const panelCls = (id) =>
    resultTab === id
      ? 'space-y-6'
      : 'space-y-6 fixed -left-[99999px] top-0 w-[1100px] pointer-events-none print:static print:left-auto print:w-auto print:pointer-events-auto';

  return (
    <div className="print-report-root space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="print-hero relative overflow-hidden bg-gradient-to-r from-[#0f2150] via-[#163573] to-[#1d4ba0] text-white rounded-2xl p-6 shadow-xl border border-indigo-400/20 flex items-center justify-between gap-6"
      >
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block px-3 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-bold uppercase tracking-widest text-indigo-200">
              {t('results.reportBadge')}
            </span>
          </div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight truncate">
            {ti.apiName}
          </h2>
          <p className="text-xs text-indigo-200/90 font-mono truncate">
            {t('results.run')}: <strong className="text-white">{report.runId}</strong> &bull; {t('results.env')}: <strong className="text-white">{ti.environment}</strong> &bull; {t('results.duration')}: <strong className="text-white">{ti.durationSeconds}s</strong>
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3 print:hidden">
            <button
              onClick={() => {
                const prevTitle = document.title;
                document.title = `K6-Performance-Report-${report.runId || 'latest'}`;
                window.print();
                setTimeout(() => { document.title = prevTitle; }, 500);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-indigo-50 shadow-md transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> {t('results.exportPdf')}
            </button>
            <button
              type="button"
              onClick={() => {
                const esc = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
                const lines = [
                  ['Section', 'Metric / Account', 'Expected / Details', 'Actual / Value', 'Status'].map(esc).join(','),
                  ['Summary', 'Run ID', '', report.runId, v.overallResult].map(esc).join(','),
                  ['Summary', 'Endpoint', '', `${ti.httpMethod || ''} ${ti.endpoint || ti.apiName || ''}`, ''].map(esc).join(','),
                  ['Summary', 'Configured / Peak Active VUs', ti.configuredVUs ?? 0, cc.peakActiveVUs ?? 0, v.concurrencyStatus].map(esc).join(','),
                  ['Summary', 'Unique Users Tested', '', us.uniqueUsersTested ?? 0, us.credentialMode].map(esc).join(','),
                  ['Summary', 'Users Passed / Failed', '', `${us.usersPassed ?? 0} / ${us.usersFailed ?? 0}`, ''].map(esc).join(','),
                  ['Summary', 'Total / Success / Failed Requests', '', `${tp.totalRequests ?? 0} / ${tp.successfulRequests ?? 0} / ${tp.failedRequests ?? 0}`, v.errorRateStatus].map(esc).join(','),
                  ['Summary', 'Actual / Successful RPS', tg.targetRps ?? 'N/A', `${tp.actualRps ?? 0} / ${tp.successfulRps ?? 0}`, v.throughputStatus].map(esc).join(','),
                  ['Summary', 'Avg / P95 / P99 / Max (ms)', `${report.thresholds?.api?.avgMs ?? 500} / ${report.thresholds?.api?.p95Ms ?? 1000}`, `${rt.avgMs ?? 0} / ${rt.p95Ms ?? 0} / ${rt.p99Ms ?? 0} / ${rt.maxMs ?? 0}`, v.responseTimeStatus].map(esc).join(','),
                  ...(us.users || []).map((u) =>
                    ['UserStatus', u.account, `VU-${u.vu} | Reqs:${u.requestsSent} | Pass:${u.successCount} | Fail:${u.failCount} | HTTP:${u.lastStatus}`, `${u.avgDurationMs} ms | ${u.errorDetails}`, u.loginStatus].map(esc).join(',')
                  ),
                ];
                const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `K6-Report-${report.runId || 'latest'}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-bold shadow-md transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> {t('re.exportCsv')}
            </button>
          </div>
        </div>

        <div className="hidden md:flex flex-col items-end gap-3 shrink-0">
          <div className="text-right">
            <div className="text-[10px] font-bold uppercase tracking-widest text-indigo-200/80">
              {t('results.overallVerdict', { defaultValue: 'Overall result' })}
            </div>
            <div
              className={`text-4xl font-black tracking-tight ${
                v.overallResult === 'PASS' ? 'text-emerald-300' : v.overallResult === 'FAIL' ? 'text-rose-300' : 'text-amber-300'
              }`}
            >
              {translatedVerdict}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { k: t('results.duration'), v: `${ti.durationSeconds ?? 0}s` },
              { k: t('results.testTypeShort', { defaultValue: 'Type' }), v: String(ti.testType || 'load') },
              { k: t('re.vus'), v: `${ti.configuredVUs ?? 0}` },
            ].map((x) => (
              <div key={x.k} className="rounded-xl bg-white/10 border border-white/15 px-3 py-1.5">
                <div className="text-[10px] uppercase tracking-wider text-indigo-200/80">{x.k}</div>
                <div className="text-sm font-bold text-white capitalize">{x.v}</div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      <div
        role="tablist"
        aria-label={t('results.tabsLabel', { defaultValue: 'Result sections' })}
        className="print:hidden flex flex-wrap gap-1.5 p-1.5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/70 dark:bg-white/[0.03]"
      >
        {resultTabs.map(({ id, label, Icon, dot }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={resultTab === id}
            onClick={() => setResultTab(id)}
            className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
              resultTab === id
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
            {dot && <span className={`w-2 h-2 rounded-full ${dot}`} />}
          </button>
        ))}
        <span
          className={`ml-auto inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border ${
            v.overallResult === 'PASS'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30'
              : v.overallResult === 'FAIL'
              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30'
              : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30'
          }`}
        >
          <span className="text-[10px] uppercase tracking-wider opacity-70">
            {t('results.overallVerdict', { defaultValue: 'Overall result' })}
          </span>
          {translatedVerdict}
        </span>
      </div>

      <div
        role="tabpanel"
        aria-hidden={resultTab !== 'overview'}
        inert={resultTab !== 'overview' ? '' : undefined}
        className={panelCls('overview')}
      >
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className={`rounded-2xl border p-5 backdrop-blur-xl ${
            v.overallResult === 'PASS'
              ? 'bg-emerald-500/10 border-emerald-500/30'
              : v.overallResult === 'FAIL'
              ? 'bg-rose-500/10 border-rose-500/30'
              : 'bg-amber-500/10 border-amber-500/30'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              {t('results.verdictTitle', { verdict: translatedVerdict })}
            </h3>
          </div>
          <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-200">
            {(v.verdictReasons && v.verdictReasons.length > 0 ? v.verdictReasons : []).map((reason, idx) => {
              const p = parseVerdictReason(reason);
              if (!p) {
                return (
                  <li key={idx} className="flex items-start gap-2">
                    <MinusCircle className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" />
                    <span>{reason}</span>
                  </li>
                );
              }
              const { Icon, cls } = REASON_STYLE[p.status] || REASON_STYLE['NOT COLLECTED'];
              return (
                <li key={idx} className="flex items-start gap-2.5">
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${cls}`} />
                  <span>
                    <strong className="text-slate-900 dark:text-white">{p.name}</strong>
                    <span className={`ml-2 text-[10px] font-bold uppercase tracking-wider ${cls}`}>{t(`status.${p.status}`, { defaultValue: t(`re.status.${p.status}`, { defaultValue: p.status }) })}</span>
                    <span className="block text-slate-600 dark:text-slate-300">{p.detail}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiCards.map((card, i) => {
            const Icon = card.Icon;
            return (
              <motion.div
                key={card.k}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                whileHover={{ y: -2 }}
                className="glass-card rounded-2xl p-4 transition-shadow hover:shadow-lg"
                style={
                  KPI_BORDER[String(card.status || '').toUpperCase()]
                    ? { borderLeftWidth: 4, borderLeftColor: KPI_BORDER[String(card.status).toUpperCase()] }
                    : undefined
                }
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {card.k}
                  </span>
                  <span className={`w-8 h-8 rounded-xl border flex items-center justify-center ${card.accent}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-2.5 tracking-tight">
                  {card.v}
                </div>
              </motion.div>
            );
          })}
        </div>

        <div className="glass-card rounded-2xl p-6">
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3">{t('results.fastSlowTitle')}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/80 dark:bg-[#101f47]/70 text-slate-600 dark:text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2.5 rounded-l-lg">{t('results.colApi')}</th>
                  <th className="px-3 py-2.5">{t('results.colExpectedAvg')}</th>
                  <th className="px-3 py-2.5">{t('results.colActualAvg')}</th>
                  <th className="px-3 py-2.5">{t('results.colDelta')}</th>
                  <th className="px-3 py-2.5">P50</th>
                  <th className="px-3 py-2.5">{t('re.p95Sla')}</th>
                  <th className="px-3 py-2.5">P99</th>
                  <th className="px-3 py-2.5">{t('results.colSpeed')}</th>
                  <th className="px-3 py-2.5 rounded-r-lg">{t('results.colVerdict')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {fastSlowRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 transition-colors">
                    <td className="px-3 py-3 font-semibold text-slate-900 dark:text-slate-100">
                      {row.apiName} <span className="text-slate-400 font-mono">({row.method})</span>
                    </td>
                    <td className="px-3 py-3">{row.expectedAvgMs} ms</td>
                    <td className="px-3 py-3 font-bold">{row.actualAvgMs} ms</td>
                    <td className={`px-3 py-3 font-semibold ${row.deltaAvgMs <= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {row.deltaAvgMs > 0
                        ? t('results.slower', { ms: row.deltaAvgMs })
                        : t('results.faster', { ms: row.deltaAvgMs })}
                    </td>
                    <td className="px-3 py-3">{row.p50Ms} ms</td>
                    <td className="px-3 py-3">{row.p95Ms} ms <span className="text-slate-400">/ {row.expectedP95Ms} ms</span></td>
                    <td className="px-3 py-3">{row.p99Ms} ms</td>
                    <td className="px-3 py-3"><StatusBadge status={row.speedStatus} /></td>
                    <td className="px-3 py-3"><StatusBadge status={row.slaVerdict} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-6">
          <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3">{t('results.expectedVsActualTitle')}</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/80 dark:bg-[#101f47]/70 text-slate-600 dark:text-slate-400 uppercase">
                <tr>
                  <th className="px-3 py-2.5 rounded-l-lg">{t('results.colMetric')}</th>
                  <th className="px-3 py-2.5">{t('results.colExpectedTarget')}</th>
                  <th className="px-3 py-2.5">{t('results.colActualMeasured')}</th>
                  <th className="px-3 py-2.5 rounded-r-lg">{t('results.colStatus')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                <tr>
                  <td className="px-3 py-2.5">{t('results.configuredVUs')}</td>
                  <td className="px-3 py-2.5">{ti.configuredVUs ?? 0} VUs</td>
                  <td className="px-3 py-2.5 font-semibold">{ti.configuredVUs ?? 0} VUs</td>
                  <td className="px-3 py-2.5"><StatusBadge status="PASS" /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.concurrentUsers')}</td>
                  <td className="px-3 py-2.5">{tg.targetConcurrentUsers ?? ti.configuredVUs ?? t('results.notConfigured')} VUs</td>
                  <td className="px-3 py-2.5 font-semibold">{cc.peakActiveVUs ?? 0} VUs</td>
                  <td className="px-3 py-2.5"><StatusBadge status={v.concurrencyStatus} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.usersPassed')}</td>
                  <td className="px-3 py-2.5">{us.collected ? `${us.uniqueUsersTested} (100%)` : t('results.notConfigured')}</td>
                  <td className="px-3 py-2.5 font-semibold text-emerald-500">
                    {us.collected ? `${us.usersPassed} (${us.userSuccessRatePct}%)` : t('results.notCollected')}
                  </td>
                  <td className="px-3 py-2.5"><StatusBadge status={!us.collected ? 'NOT COLLECTED' : us.usersFailed === 0 ? 'PASS' : 'FAIL'} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.usersFailed')}</td>
                  <td className="px-3 py-2.5">0 (0%)</td>
                  <td className="px-3 py-2.5 font-semibold text-rose-500">
                    {us.collected ? `${us.usersFailed} (${us.userFailureRatePct}%)` : t('results.notCollected')}
                  </td>
                  <td className="px-3 py-2.5"><StatusBadge status={!us.collected ? 'NOT COLLECTED' : us.usersFailed === 0 ? 'PASS' : 'FAIL'} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.totalRequests')}</td>
                  <td className="px-3 py-2.5">&gt; 0</td>
                  <td className="px-3 py-2.5 font-semibold">{numFmt.format(tp.totalRequests || 0)}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={(tp.totalRequests || 0) > 0 ? 'PASS' : 'FAIL'} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.successfulRequests')}</td>
                  <td className="px-3 py-2.5">{numFmt.format(tp.totalRequests || 0)} ({tp.successRatePercent}%)</td>
                  <td className="px-3 py-2.5 font-semibold text-emerald-500">{numFmt.format(tp.successfulRequests || 0)}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={(tp.failedRequests || 0) === 0 ? 'PASS' : 'WARNING'} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.failedRequests')}</td>
                  <td className="px-3 py-2.5">0</td>
                  <td className="px-3 py-2.5 font-semibold text-rose-500">{numFmt.format(tp.failedRequests || 0)}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={(tp.failedRequests || 0) === 0 ? 'PASS' : 'FAIL'} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.requestsPerSec')}</td>
                  <td className="px-3 py-2.5">{tg.targetRps ?? t('results.notConfigured')}</td>
                  <td className="px-3 py-2.5 font-semibold">{tp.actualRps} RPS ({tp.successfulRps} RPS)</td>
                  <td className="px-3 py-2.5"><StatusBadge status={v.throughputStatus} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.avgResponse')}</td>
                  <td className="px-3 py-2.5">&lt; {report.thresholds?.api?.avgMs ?? 500} ms</td>
                  <td className="px-3 py-2.5 font-semibold">{rt.avgMs} ms</td>
                  <td className="px-3 py-2.5"><StatusBadge status={(tp.totalRequests > 0 && tp.successfulRequests === 0) ? 'FAIL' : (rt.avgMs <= (report.thresholds?.api?.avgMs ?? 500) ? 'PASS' : 'FAIL')} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.maxResponseTime')}</td>
                  <td className="px-3 py-2.5">&lt; {report.thresholds?.api?.p99Ms ?? 2000} ms</td>
                  <td className="px-3 py-2.5 font-semibold">{rt.maxMs} ms</td>
                  <td className="px-3 py-2.5"><StatusBadge status={(tp.totalRequests > 0 && tp.successfulRequests === 0) ? 'FAIL' : (rt.maxMs <= (report.thresholds?.api?.p99Ms ?? 2000) ? 'PASS' : 'WARNING')} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.p95p99')}</td>
                  <td className="px-3 py-2.5">&lt; {report.thresholds?.api?.p95Ms} / {report.thresholds?.api?.p99Ms} ms</td>
                  <td className="px-3 py-2.5 font-semibold">{rt.p95Ms} / {rt.p99Ms} ms</td>
                  <td className="px-3 py-2.5"><StatusBadge status={v.responseTimeStatus} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.errorRate')}</td>
                  <td className="px-3 py-2.5">&lt; {report.thresholds?.api?.errorRatePercent}%</td>
                  <td className="px-3 py-2.5 font-semibold">{tp.errorRatePercent}%</td>
                  <td className="px-3 py-2.5"><StatusBadge status={v.errorRateStatus} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.pgTitle')}</td>
                  <td className="px-3 py-2.5">{t('re.collected')}</td>
                  <td className="px-3 py-2.5 font-semibold">{db.status === 'COLLECTED' ? `${db.peakConnections}/${db.maxConnections} (${db.maxConnectionUtilizationPct}%)` : db.status}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={db.status} /></td>
                </tr>
                <tr>
                  <td className="px-3 py-2.5">{t('results.dockerTitle')}</td>
                  <td className="px-3 py-2.5">{t('re.collected')}</td>
                  <td className="px-3 py-2.5 font-semibold">{inf.status === 'COLLECTED' ? `CPU ${inf.backendMaxCpuPct}% / RAM ${inf.backendMaxMemPct}%` : inf.status}</td>
                  <td className="px-3 py-2.5"><StatusBadge status={inf.status} /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div
        role="tabpanel"
        aria-hidden={resultTab !== 'charts'}
        inert={resultTab !== 'charts' ? '' : undefined}
        className={panelCls('charts')}
      >
        <div role="group" className="print:hidden flex flex-wrap gap-1.5">
          {[
            ['all', t('re.chartAll', { defaultValue: 'All charts' })],
            ['load', t('results.chartVus')],
            ['rps', t('results.chartRps')],
            ['latency', t('results.chartLatency')],
            ['status', t('results.chartStatus')],
            ['table', t('results.secondBySecondTitle')],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setChartView(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                chartView === id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className={`grid grid-cols-1 gap-6 ${chartView === 'all' ? 'lg:grid-cols-2' : ''}`}>
          <div className={`glass-card rounded-2xl p-5 ${showChart('load')}`}>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{t('results.chartVus')}</h4>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={k6Series}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="time" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend />
                  <Line type="monotone" dataKey="vus" name={t('re.vus')} stroke="#6366f1" strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="concurrentReqs" name={t('re.concurrentReqsLegend')} stroke="#38bdf8" strokeWidth={2.2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={`glass-card rounded-2xl p-5 ${showChart('rps')}`}>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{t('results.chartRps')}</h4>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={k6Series}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="time" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend />
                  <Line type="monotone" dataKey="rps" name={t('re.totalRps')} stroke="#38bdf8" strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="successRps" name={t('re.successRps')} stroke="#10b981" strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="failedRps" name={t('re.failedRps')} stroke="#f43f5e" strokeWidth={2.2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={`glass-card rounded-2xl p-5 ${showChart('latency')}`}>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{t('results.chartLatency')}</h4>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={k6Series}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="time" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend />
                  <Line type="monotone" dataKey="avgDurationMs" name={t('re.avgMs')} stroke="#a855f7" strokeWidth={2.2} dot={false} />
                  <Line type="monotone" dataKey="p95DurationMs" name={t('re.p95Ms')} stroke="#f59e0b" strokeWidth={2.2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={`glass-card rounded-2xl p-5 ${showChart('status')}`}>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-3">{t('results.chartStatus')}</h4>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusBars}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke={axisColor} fontSize={11} />
                  <YAxis stroke={axisColor} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name={t('re.http')} fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

      {(report.distributed || (report.workerBreakdown || []).length > 0) && (() => {
        const workers = report.workerBreakdown || [];
        const ipSummary = Array.isArray(report.ipHitSummary) && report.ipHitSummary.length > 0
          ? report.ipHitSummary
          : Object.values(
              workers.reduce((acc, w) => {
                const ip = w.verifiedEgressIp || w.publicIp || 'unknown';
                if (!acc[ip]) {
                  acc[ip] = { ip, workers: [], workerCount: 0, totalRequests: 0, successfulRequests: 0, failedRequests: 0, http429: 0, http5xx: 0, rps: 0, avgMs: w.avgMs || 0, p95Ms: 0 };
                }
                acc[ip].workers.push(w.workerName);
                acc[ip].workerCount = acc[ip].workers.length;
                acc[ip].totalRequests += Number(w.totalRequests || 0);
                acc[ip].successfulRequests += Number(w.successfulRequests || 0);
                acc[ip].failedRequests += Number(w.failedRequests || 0);
                acc[ip].http429 += Number(w.http429 || 0);
                acc[ip].http5xx += Number(w.http500 || 0) + Number(w.http502 || 0) + Number(w.http503 || 0) + Number(w.http504 || 0);
                acc[ip].rps = Number((acc[ip].rps + Number(w.rps || 0)).toFixed(2));
                acc[ip].p95Ms = Math.max(acc[ip].p95Ms, Number(w.p95Ms || 0));
                return acc;
              }, {})
            );
        return (
          <div className="glass-card rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Per-IP Hit Summary &amp; Distributed Worker Breakdown
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Shows every verified source IP that hit the target API, total hits per IP, and individual worker segment details.
                </p>
              </div>
              <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                {ipSummary.length} Source IP(s) • {workers.length} Worker(s)
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Source IP (Hit API)</th>
                    <th className="px-3 py-2.5">Workers Using This IP</th>
                    <th className="px-3 py-2.5">Total Requests</th>
                    <th className="px-3 py-2.5">Success / Failed</th>
                    <th className="px-3 py-2.5">HTTP 429 / 5xx</th>
                    <th className="px-3 py-2.5">Avg / P95</th>
                    <th className="px-3 py-2.5">RPS</th>
                  </tr>
                </thead>
                <tbody>
                  {ipSummary.map((row) => (
                    <tr key={row.ip} className="border-t border-slate-200/70 dark:border-slate-800">
                      <td className="px-3 py-2 font-mono font-bold text-indigo-600 dark:text-indigo-300">{row.ip}</td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                        {row.workerCount} ({(row.workers || []).join(', ')})
                      </td>
                      <td className="px-3 py-2 font-bold text-slate-900 dark:text-white">{row.totalRequests}</td>
                      <td className="px-3 py-2">
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{row.successfulRequests}</span> /{' '}
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">{row.failedRequests}</span>
                      </td>
                      <td className="px-3 py-2 text-rose-600 dark:text-rose-400">{row.http429} / {row.http5xx}</td>
                      <td className="px-3 py-2">{row.avgMs} / {row.p95Ms} ms</td>
                      <td className="px-3 py-2 font-semibold">{row.rps}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Worker</th>
                    <th className="px-3 py-2.5">Verified Egress IP</th>
                    <th className="px-3 py-2.5">Target API</th>
                    <th className="px-3 py-2.5">VUs / Segment</th>
                    <th className="px-3 py-2.5">CSV Slice</th>
                    <th className="px-3 py-2.5">Requests (Pass / Fail)</th>
                    <th className="px-3 py-2.5">429 / 5xx</th>
                    <th className="px-3 py-2.5">Avg / P95</th>
                    <th className="px-3 py-2.5">RPS</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {workers.map((w) => (
                    <tr key={w.workerId} className="border-t border-slate-200/70 dark:border-slate-800">
                      <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">{w.workerName}</td>
                      <td className="px-3 py-2 font-mono text-indigo-600 dark:text-indigo-300">{w.verifiedEgressIp || w.publicIp}</td>
                      <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300 max-w-xs truncate">{report.apiName}</td>
                      <td className="px-3 py-2">{w.assignedVUs} <span className="text-[10px] text-slate-400">({w.segmentSpec || 'full'})</span></td>
                      <td className="px-3 py-2 font-mono">{w.csvStartRow}–{w.csvEndRow} ({w.csvRowCount})</td>
                      <td className="px-3 py-2">{w.totalRequests} ({w.successfulRequests}/{w.failedRequests})</td>
                      <td className="px-3 py-2 text-rose-600 dark:text-rose-400">{w.http429 || 0} / {(w.http500 || 0) + (w.http502 || 0) + (w.http503 || 0) + (w.http504 || 0)}</td>
                      <td className="px-3 py-2">{w.avgMs} / {w.p95Ms} ms</td>
                      <td className="px-3 py-2 font-semibold">{w.rps}</td>
                      <td className="px-3 py-2 font-bold">{w.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {k6Series.length > 0 && (
          <div className={`glass-card rounded-2xl p-6 space-y-3 ${showChart('table')}`}>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('results.secondBySecondTitle')}</h3>
            <div className="print-expand overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-200/70 dark:border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/90 dark:bg-[#101f47]/90 text-slate-600 dark:text-slate-400 uppercase sticky top-0">
                  <tr>
                    <th className="px-3 py-2">{t('results.colTimeSec')}</th>
                    <th className="px-3 py-2">{t('results.colThreadsVus')}</th>
                    <th className="px-3 py-2">{t('results.concurrentReqs')}</th>
                    <th className="px-3 py-2">{t('re.totalRps')}</th>
                    <th className="px-3 py-2">{t('re.successRps')}</th>
                    <th className="px-3 py-2">{t('re.failedRps')}</th>
                    <th className="px-3 py-2">{t('re.avgMs')}</th>
                    <th className="px-3 py-2">{t('re.p95Ms')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 font-mono">
                  {k6Series.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                      <td className="px-3 py-2 font-semibold">{row.time}</td>
                      <td className="px-3 py-2 text-indigo-600 dark:text-indigo-400 font-bold">{row.vus}</td>
                      <td className="px-3 py-2">{row.concurrentReqs}</td>
                      <td className="px-3 py-2">{row.rps}</td>
                      <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400">{row.successRps}</td>
                      <td className={`px-3 py-2 ${row.failedRps > 0 ? 'text-rose-500 font-bold' : ''}`}>{row.failedRps}</td>
                      <td className="px-3 py-2">{row.avgDurationMs}</td>
                      <td className="px-3 py-2">{row.p95DurationMs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div
        role="tabpanel"
        aria-hidden={resultTab !== 'users'}
        inert={resultTab !== 'users' ? '' : undefined}
        className={panelCls('users')}
      >
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('results.userSummaryTitle')}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('results.userSummarySub')}</p>
            </div>
            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25">
              {credentialModeLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.configuredVsActualVUs')}</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {ti.configuredVUs ?? 0} / <span className="text-indigo-500">{cc.peakActiveVUs ?? 0}</span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.uniqueUsersTested')}</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {us.collected ? numFmt.format(us.uniqueUsersTested) : t('results.notCollected')}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.usersPassed')}</div>
              <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {us.collected ? `${numFmt.format(us.usersPassed)} (${us.userSuccessRatePct}%)` : '-'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.usersFailed')}</div>
              <div className={`text-base font-bold mt-0.5 ${us.usersFailed > 0 ? 'text-rose-500' : 'text-slate-700 dark:text-slate-300'}`}>
                {us.collected ? `${numFmt.format(us.usersFailed)} (${us.userFailureRatePct}%)` : '-'}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.totalRequests')}</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {numFmt.format(tp.totalRequests || 0)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.reqSuccessVsFail')}</div>
              <div className="text-base font-bold mt-0.5">
                <span className="text-emerald-500">{numFmt.format(tp.successfulRequests || 0)}</span>
                {' / '}
                <span className="text-rose-500">{numFmt.format(tp.failedRequests || 0)}</span>
              </div>
            </div>
          </div>

          {report.authSummary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs pt-2 border-t border-slate-200/70 dark:border-white/10">
              <div className="rounded-xl bg-slate-50 dark:bg-white/[0.02] p-2.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('re.loginsPassed')}</div>
                <div className="font-mono font-bold text-emerald-500 mt-0.5">{report.authSummary.loginsSuccess ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-white/[0.02] p-2.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('re.loginsFailed')}</div>
                <div className="font-mono font-bold text-rose-500 mt-0.5">{report.authSummary.loginsFailed ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-white/[0.02] p-2.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('re.tokenRefreshes')}</div>
                <div className="font-mono font-bold text-indigo-500 mt-0.5">{report.authSummary.tokenRefreshes ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-white/[0.02] p-2.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('re.refreshFailures')}</div>
                <div className="font-mono font-bold text-rose-500 mt-0.5">{report.authSummary.refreshFailures ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-white/[0.02] p-2.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('re.unauthorized401')}</div>
                <div className="font-mono font-bold text-amber-500 mt-0.5">{report.authSummary.unauthorized401 ?? 0}</div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-white/[0.02] p-2.5">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">{t('re.forbidden403')}</div>
                <div className="font-mono font-bold text-rose-500 mt-0.5">{report.authSummary.forbidden403 ?? 0}</div>
              </div>
            </div>
          )}

          {(us.users || []).length > 0 && (
            <div className="space-y-3 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t('results.userWiseStatusTitle')} ({filteredUsers.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={t('results.searchUserPlaceholder')}
                    className="px-3 py-1 rounded-lg text-xs bg-white dark:bg-[#0c1a40] border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  /><InfoTip id="misc_userSearch" />
                  {['ALL', 'PASS', 'FAIL'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setUserFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                        userFilter === f
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {f === 'ALL' ? t('re.filterAll') : f === 'PASS' ? t('re.filterPass') : t('re.filterFail')}
                    </button>
                  ))}<InfoTip id="misc_userFilter" />
                </div>
              </div>

              <div className="print-expand overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-200/70 dark:border-white/10">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/90 dark:bg-[#101f47]/90 text-slate-600 dark:text-slate-400 uppercase sticky top-0">
                    <tr>
                      <th className="px-3 py-2">{t('results.colUserAccount')}</th>
                      <th className="px-3 py-2">{t('re.vuShort')}</th>
                      <th className="px-3 py-2">{t('results.colReqsSent')}</th>
                      <th className="px-3 py-2">{t('results.colPassFail')}</th>
                      <th className="px-3 py-2">{t('results.colStatus')}</th>
                      <th className="px-3 py-2">{t('results.colLoginStatus')}</th>
                      <th className="px-3 py-2">{t('re.avgMs')}</th>
                      <th className="px-3 py-2">{t('results.colErrorDetails')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                    {filteredUsers.slice(0, 200).map((u, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                        <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-white">{u.account}</td>
                        <td className="px-3 py-2 font-mono">{t('re.vuN', { n: u.vu })}</td>
                        <td className="px-3 py-2 font-mono">{u.requestsSent}</td>
                        <td className="px-3 py-2 font-mono">
                          <span className="text-emerald-500">{u.successCount}</span> / <span className="text-rose-500">{u.failCount}</span>
                        </td>
                        <td className="px-3 py-2 font-mono">{u.lastStatus}</td>
                        <td className="px-3 py-2"><StatusBadge status={u.loginStatus === 'PARTIAL' ? 'WARNING' : u.loginStatus} /></td>
                        <td className="px-3 py-2 font-mono">{u.avgDurationMs} ms</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-rose-500 dark:text-rose-300 break-all">{u.errorDetails}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-hidden={resultTab !== 'requests'}
        inert={resultTab !== 'requests' ? '' : undefined}
        className={panelCls('requests')}
      >
        {(report.responseSamples || []).length > 0 && (
          <div className="glass-card rounded-2xl p-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-3">{t('results.samplesTitle')}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-100/80 dark:bg-[#101f47]/70 text-slate-600 dark:text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">{t('results.colMethod')}</th>
                    <th className="px-3 py-2.5">{t('results.colUrl')}</th>
                    <th className="px-3 py-2.5">{t('results.colPayload')}</th>
                    <th className="px-3 py-2.5">{t('results.colStatus')}</th>
                    <th className="px-3 py-2.5">{t('results.colTime')}</th>
                    <th className="px-3 py-2.5">{t('results.colResult')}</th>
                    <th className="px-3 py-2.5">{t('results.colResponse')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                  {report.responseSamples.map((s, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2.5 font-bold">{s.method}</td>
                      <td className="px-3 py-2.5 font-mono">{s.url}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] break-all text-slate-500 dark:text-slate-400">{s.reqPayload || '-'}</td>
                      <td className="px-3 py-2.5">{s.status}</td>
                      <td className="px-3 py-2.5">{s.durationMs} ms</td>
                      <td className="px-3 py-2.5"><StatusBadge status={s.result} /></td>
                      <td className="px-3 py-2.5 font-mono text-[11px] break-all text-slate-700 dark:text-slate-300">{s.body}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('results.threadProcessTitle')}</h3>
            <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20 uppercase">
              {ti.testType || 'load'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.configuredVUs')}</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{ti.configuredVUs ?? 0} VUs</div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.peakActiveVUs')}</div>
              <div className="text-base font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">{cc.peakActiveVUs ?? 0} ({t('results.avgShort')}: {cc.avgActiveVUs ?? 0})</div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.concurrentReqs')}</div>
              <div className="text-base font-bold text-sky-600 dark:text-sky-400 mt-0.5">{cc.peakConcurrentReqs ?? 0} ({t('results.avgShort')}: {cc.avgConcurrentReqs ?? 0})</div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.connReuse')}</div>
              <div className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{cc.connectionReusePct ?? 0}%</div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.newConns')}</div>
              <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{numFmt.format(cc.newConnections ?? 0)}</div>
            </div>
            <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
              <div className="text-slate-500 dark:text-slate-400">{t('results.connErrorsTimeouts')}</div>
              <div className={`text-base font-bold mt-0.5 ${(cc.connectionFailures || 0) + (cc.connectionTimeouts || 0) > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                {cc.connectionFailures ?? 0} / {cc.connectionTimeouts ?? 0}
              </div>
            </div>
          </div>

          {Array.isArray(ti.stages) && ti.stages.length > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2 pt-1">
              <span className="font-semibold">{t('results.stagesSchedule')}:</span>
              {ti.stages.map((s, idx) => (
                <span key={idx} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 font-mono">
                  {s.target} VUs ({s.duration})
                </span>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200/70 dark:border-white/10">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              {t('results.protocolTimingTitle')}
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
              {[
                { k: t('re.minMax'), v: `${rt.minMs ?? 0} / ${rt.maxMs ?? 0} ms` },
                { k: t('re.p50p90'), v: `${rt.p50Ms ?? 0} / ${rt.p90Ms ?? 0} ms` },
                { k: t('re.dnsLookup'), v: `${rt.dnsLookupAvgMs ?? 0} ms` },
                { k: t('re.tcpConnect'), v: `${rt.tcpConnectAvgMs ?? 0} ms` },
                { k: t('re.tlsHandshake'), v: `${rt.tlsHandshakeAvgMs ?? 0} ms` },
                { k: t('re.ttfbWait'), v: `${rt.ttfbAvgMs ?? 0} ms` },
                { k: t('re.download'), v: `${rt.downloadAvgMs ?? 0} ms` },
              ].map((item) => (
                <div key={item.k} className="rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/5 p-2.5">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{item.k}</div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">{item.v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {hasRateLimit && (
        <div
          role="tabpanel"
          aria-hidden={resultTab !== 'ratelimit'}
          inert={resultTab !== 'ratelimit' ? '' : undefined}
          className={panelCls('ratelimit')}
        >
          {report.rateLimitAnalysis && (
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('ratelimit.slaSectionTitle')}</h3>
                <StatusBadge status={report.rateLimitAnalysis.total429 > 0 ? 'WARNING' : 'PASS'} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
                  <div className="text-slate-500 dark:text-slate-400">{t('ratelimit.actualThroughput')}</div>
                  <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{report.rateLimitAnalysis.actualRps} RPS</div>
                </div>
                <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
                  <div className="text-slate-500 dark:text-slate-400">{t('ratelimit.remainingBudget')}</div>
                  <div className="text-base font-bold text-emerald-500 mt-0.5">{report.rateLimitAnalysis.remainingBudget ?? t('ratelimit.unknown')}</div>
                </div>
                <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
                  <div className="text-slate-500 dark:text-slate-400">{t('ratelimit.count429')}</div>
                  <div className={`text-base font-bold mt-0.5 ${report.rateLimitAnalysis.total429 > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                    {numFmt.format(report.rateLimitAnalysis.total429 || 0)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
                  <div className="text-slate-500 dark:text-slate-400">{t('ratelimit.retryCount')}</div>
                  <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{numFmt.format(report.rateLimitAnalysis.retryCount || 0)}</div>
                </div>
                <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
                  <div className="text-slate-500 dark:text-slate-400">{t('ratelimit.queueWaitTime')}</div>
                  <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{report.rateLimitAnalysis.avgQueueWaitMs ?? 0} ms</div>
                </div>
                <div className="rounded-xl bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 p-3">
                  <div className="text-slate-500 dark:text-slate-400">{t('ratelimit.unknownLimits')}</div>
                  <div className="text-base font-bold text-amber-500 mt-0.5">{report.rateLimitAnalysis.unknownCount ?? 0}</div>
                </div>
              </div>

              {(report.rateLimitAnalysis.endpoints || []).length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-white/10">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100/90 dark:bg-[#101f47]/90 text-slate-600 dark:text-slate-400 uppercase">
                      <tr>
                        <th className="px-3 py-2">{t('re.endpoint')}</th>
                        <th className="px-3 py-2">{t('re.colStatusLbl')}</th>
                        <th className="px-3 py-2">{t('ratelimit.detectedVsConfig')}</th>
                        <th className="px-3 py-2">{t('ratelimit.colRemaining')}</th>
                        <th className="px-3 py-2">{t('ratelimit.colScope')}</th>
                        <th className="px-3 py-2">{t('ratelimit.colSource')}</th>
                        <th className="px-3 py-2">429s</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 font-mono">
                      {report.rateLimitAnalysis.endpoints.map((ep, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2 font-semibold">{ep.method} {ep.url}</td>
                          <td className="px-3 py-2">{ep.detectionStatus}</td>
                          <td className="px-3 py-2">{ep.detectedLimit ?? t('re.unknownLimit')} / {ep.configuredLimit ?? t('re.notAvailable')}</td>
                          <td className="px-3 py-2">{ep.remaining ?? '-'}</td>
                          <td className="px-3 py-2 uppercase">{ep.scope || t('re.scopeUnknown')}</td>
                          <td className="px-3 py-2">{ep.detectionSource}</td>
                          <td className="px-3 py-2">{ep.throttled429Count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div
        role="tabpanel"
        aria-hidden={resultTab !== 'infra'}
        inert={resultTab !== 'infra' ? '' : undefined}
        className={panelCls('infra')}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="glass-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t('results.pgTitle')}</h4>
              <StatusBadge status={db.status} />
            </div>
            {db.status === 'COLLECTED' ? (
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                <div>{t('re.maxConnections')}: <strong>{db.maxConnections}</strong></div>
                <div>{t('re.peakConnections')}: <strong>{db.peakConnections}</strong></div>
                <div>{t('re.utilization')}: <strong>{db.maxConnectionUtilizationPct}%</strong></div>
                <div>{t('re.deadlocksBlocked')}: <strong>{db.deadlocks} / {db.blockedQueries}</strong></div>
              </div>
            ) : (
              <p className="text-xs text-amber-600 dark:text-amber-300">{db.reason}</p>
            )}
          </div>

          <div className="glass-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">{t('results.dockerTitle')}</h4>
              <StatusBadge status={inf.status} />
            </div>
            {inf.status === 'COLLECTED' ? (
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
                <div>{t('re.backendCpuPeak')}: <strong>{inf.backendMaxCpuPct}%</strong></div>
                <div>{t('re.backendRamPeak')}: <strong>{inf.backendMaxMemPct}%</strong></div>
                <div>{t('re.dbCpuPeak')}: <strong>{inf.dbMaxCpuPct}%</strong></div>
                <div>{t('re.restarts')}: <strong>{inf.containerRestarts}</strong></div>
              </div>
            ) : (
              <p className="text-xs text-amber-600 dark:text-amber-300">{inf.reason}</p>
            )}
          </div>
        </div>
      </div>

      <div
        role="tabpanel"
        aria-hidden={resultTab !== 'insights'}
        inert={resultTab !== 'insights' ? '' : undefined}
        className={panelCls('insights')}
      >
        {(v.rootCauseAnalysis || []).length > 0 && (
          <div className="glass-card rounded-2xl p-6 space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {t('re.rootCauseTitle')}
            </h3>
            <div className="space-y-2.5">
              {v.rootCauseAnalysis.map((rca, idx) => (
                <div key={idx} className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-amber-800 dark:text-amber-300">
                    <span>{rca.category}</span>
                    <StatusBadge status={rca.status === 'CONFIRMED' ? 'FAIL' : 'WARNING'} />
                  </div>
                  <div className="text-slate-700 dark:text-slate-200">
                    <strong>{t('re.evidence', { status: t(`re.status.${rca.status}`, { defaultValue: rca.status }) })}:</strong> {rca.evidence}
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{rca.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="glass-card rounded-2xl p-6 space-y-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('results.bottlenecksTitle')}</h3>
          {(v.bottlenecks || []).length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-emerald-500">
              <CheckCircle2 className="w-4 h-4" /> {t('results.noBottlenecks')}
            </div>
          ) : (
            v.bottlenecks.map((b, i) => (
              <div key={i} className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between font-bold text-rose-700 dark:text-rose-300">
                  <span className="flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {b.issue}</span>
                  <StatusBadge status={b.severity} />
                </div>
                <div className="text-slate-700 dark:text-slate-200"><strong>{t('results.observed')}:</strong> {b.observed} | <strong>{t('results.expected')}:</strong> {b.expected}</div>
                <div className="text-slate-700 dark:text-slate-200"><strong>{t('results.cause')}:</strong> {b.cause}</div>
                <div className="text-slate-700 dark:text-slate-200"><strong>{t('results.optimization')}:</strong> {b.optimization}</div>
              </div>
            ))
          )}
          {(v.recommendations || []).length > 0 && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {t('results.recommendationsTitle')}
              </h4>
              <ul className="list-disc list-inside text-xs text-slate-700 dark:text-slate-300 space-y-1">
                {v.recommendations.map((rec, idx) => (
                  <li key={idx}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
