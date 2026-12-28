import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  Database,
  FolderOpen,
  History,
  PlayCircle,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
  Zap,
  CheckCircle2,
  ChevronRight,
  Menu,
  X,
  Home,
  Rocket,
  Sun,
  Moon,
  User,
  Shield,
  BookOpen,
} from 'lucide-react';
import { ApiRunnerPage } from './components/ApiRunnerPage.jsx';
import { TestGuidePage } from './components/TestGuidePage.jsx';
import { ResultsDashboardPage } from './components/ResultsDashboardPage.jsx';
import { DatabaseSeedPage } from './components/DatabaseSeedPage.jsx';
import { HistoryPage } from './components/HistoryPage.jsx';
import { ReportsBrowserPage } from './components/ReportsBrowserPage.jsx';
import { RateLimitManagerPage } from './components/RateLimitManagerPage.jsx';
import { LanguageSwitcher } from './components/LanguageSwitcher.jsx';

export default function App() {
  const { t, i18n } = useTranslation();
  const numFmt = new Intl.NumberFormat(i18n.language || 'en');

  const [tab, setTab] = useState('runner');
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('k6-theme');
    return saved ? saved === 'dark' : true;
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [configs, setConfigs] = useState(null);
  const [runs, setRuns] = useState([]);
  const [activeReport, setActiveReport] = useState(null);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState([]);
<<<<<<< Updated upstream
  const [traces, setTraces] = useState([]);
  const [completedRunId, setCompletedRunId] = useState(null);
  const [requestedScenario, setRequestedScenario] = useState(null);
=======
  const [completedRunId, setCompletedRunId] = useState(null);
>>>>>>> Stashed changes

  const NAV_SECTIONS = [
    {
      group: t('nav.loadTesting'),
      items: [
        { id: 'runner', label: t('nav.runner'), icon: PlayCircle },
        { id: 'guide', label: t('nav.testGuide'), icon: BookOpen },
      ],
    },
    {
      group: t('nav.analyticsReports'),
      items: [
        { id: 'results', label: t('nav.results'), icon: Activity },
        { id: 'history', label: t('nav.history'), icon: History },
        { id: 'reports', label: 'Reports', icon: FolderOpen },
      ],
    },
    {
      group: t('nav.dataDatabase'),
      items: [{ id: 'database', label: t('nav.database'), icon: Database }],
    },
  ];

  const PAGE_TITLES = {
    runner: { title: t('pages.runnerTitle'), subtitle: t('pages.runnerSub') },
    guide: { title: t('pages.testGuideTitle'), subtitle: t('pages.testGuideSub') },
    ratelimit: { title: t('pages.ratelimitTitle'), subtitle: t('pages.ratelimitSub') },
    results: { title: t('pages.resultsTitle'), subtitle: t('pages.resultsSub') },
    database: { title: t('pages.databaseTitle'), subtitle: t('pages.databaseSub') },
    history: { title: t('pages.historyTitle'), subtitle: t('pages.historySub') },
  };

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('k6-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const loadConfigs = async () => {
    const res = await fetch('/api/configs');
    setConfigs(await res.json());
  };

  const loadHistory = async () => {
    const res = await fetch('/api/reports');
    const data = await res.json();
    setRuns(data.runs || []);
    if (!activeReport && data.runs && data.runs.length > 0) {
      loadReportById(data.runs[0].runId);
    }
  };

  const loadReportById = async (runId) => {
    const res = await fetch(`/api/reports/${encodeURIComponent(runId)}`);
    if (res.ok) {
      setActiveReport(await res.json());
    }
  };

  useEffect(() => {
    loadConfigs();
    loadHistory();

    const es = new EventSource('/api/tests/stream');
    es.addEventListener('status', (e) => {
      const d = JSON.parse(e.data);
      setRunning(d.status === 'running');
    });
    es.addEventListener('log', (e) => {
      const d = JSON.parse(e.data);
      const line = String(d.line || '');
      setLogs((prev) => [...prev.slice(-4999), line]);
      if (line.includes('[K6_TRACE]')) {
        try {
          let raw = line.slice(line.indexOf('[K6_TRACE]') + 10).trim();
          const srcIdx = raw.lastIndexOf('" source=');
          if (srcIdx !== -1) raw = raw.slice(0, srcIdx);
          if (raw.includes('\\"')) raw = raw.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
          const parsed = JSON.parse(raw);
          setTraces((prev) => (prev.length < 5000 ? [...prev, parsed] : prev));
        } catch (_) {}
      }
    });
    es.addEventListener('done', async (e) => {
      const d = JSON.parse(e.data);
      setRunning(false);
      await loadHistory();
      if (d.latestRun?.runId) {
        await loadReportById(d.latestRun.runId);
        setCompletedRunId(d.latestRun.runId);
      }
    });
    return () => es.close();
  }, []);

  const handleRunTest = async (payload) => {
    setCompletedRunId(null);
    setLogs([]);
    setTraces([]);
    setRunning(true);
    const res = await fetch('/api/tests/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json();
      setLogs([`[ERROR] ${err.error}`]);
      setRunning(false);
    }
  };

  const handleStopTest = async () => {
    await fetch('/api/tests/stop', { method: 'POST' });
    setRunning(false);
  };

  const handleSaveApi = async (payload) => {
    const res = await fetch('/api/configs/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await loadConfigs();
      alert(t('runner.savedSuccess', { id: payload.id, channel: payload.channel }));
    }
  };

  const currentMeta = PAGE_TITLES[tab] || PAGE_TITLES.runner;
  const userCount = configs?.users?.count ?? 0;

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-slate-50 via-indigo-50/40 to-purple-50/30 dark:from-[#060918] dark:via-[#0b1026] dark:to-[#101230] text-slate-900 dark:text-slate-100 transition-colors duration-300">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 md:sticky md:top-0 md:h-screen overflow-y-auto ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          } ${sidebarCollapsed ? 'md:w-20' : 'w-68'
          } bg-[#0b0f24]/95 backdrop-blur-xl text-slate-100 flex flex-col justify-between border-r border-indigo-500/20 transition-all duration-200 shrink-0 print:hidden`}
      >
        <div>
          <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 flex items-center justify-center shrink-0 shadow-lg shadow-indigo-500/30">
                <Zap className="w-5 h-5 text-white" />
              </div>
              {!sidebarCollapsed && (
                <div className="truncate">
                  <div className="text-sm font-extrabold tracking-tight text-white">{t('brand.name')}</div>
                  <div className="text-[11px] text-indigo-300/80">{t('brand.subtitle')}</div>
                </div>
              )}
            </div>
            <button
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden md:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-5">
            {NAV_SECTIONS.map((sec) => (
              <div key={sec.group}>
                {!sidebarCollapsed && (
                  <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-widest text-indigo-300/60">
                    {sec.group}
                  </div>
                )}
                <div className="space-y-1">
                  {sec.items.map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        title={item.label}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${active
                          ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-600/30'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                          }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {!sidebarCollapsed && (
          <div className="p-3 space-y-3">
            <div className="rounded-2xl bg-gradient-to-br from-indigo-950/90 via-purple-950/70 to-slate-900 border border-indigo-500/25 p-4 text-center space-y-2">
              <div className="w-10 h-10 mx-auto rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-lg shadow-purple-500/30">
                <Rocket className="w-5 h-5 text-white" />
              </div>
              <div className="text-xs font-bold text-white">{t('brand.footerTitle')}</div>
              <div className="pt-1.5 flex justify-between text-[11px] text-indigo-200/90 border-t border-white/10">
                <span>{t('brand.accounts')}: <strong>{numFmt.format(userCount)}</strong></span>
                <span>{t('brand.runs')}: <strong>{numFmt.format(runs.length)}</strong></span>
              </div>
            </div>

            <div className="px-2 py-1 flex items-center gap-2 text-xs text-slate-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/60" />
              <span>{t('brand.systemOnline')}</span>
            </div>
          </div>
        )}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white/80 dark:bg-[#0b0f24]/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-indigo-500/20 px-4 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-20 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Home className="w-3.5 h-3.5 text-indigo-500 hidden sm:inline" />
                <span className="hidden sm:inline">{t('brand.name')}</span>
                <ChevronRight className="w-3.5 h-3.5 hidden sm:inline" />
                <span className="text-slate-800 dark:text-slate-100 font-bold truncate">{currentMeta.title}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden lg:block">{currentMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher />

            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${running
                ? 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/30'
                : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                }`}
            >
              <span className={`w-2 h-2 rounded-full ${running ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'}`} />
              <span className="hidden lg:inline">{running ? t('header.testRunning') : t('header.engineReady')}</span>
            </div>

            <button
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? t('header.switchLight') : t('header.switchDark')}
              className="p-2 rounded-full border border-slate-200 dark:border-indigo-500/25 bg-white dark:bg-slate-900/80 text-slate-700 dark:text-indigo-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                loadConfigs();
                loadHistory();
              }}
              title={t('header.refresh')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 dark:border-indigo-500/25 bg-white dark:bg-slate-900/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" /> <span className="hidden xl:inline">{t('header.refresh')}</span>
            </button>

            {tab !== 'runner' && (
              <button
                onClick={() => setTab('runner')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-blue-600 to-purple-600 text-xs font-semibold text-white hover:from-blue-500 hover:to-purple-500 shadow-md shadow-indigo-500/25"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> <span className="hidden sm:inline">{t('header.newTest')}</span>
              </button>
            )}

            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-indigo-500/20">
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shadow">
                <User className="w-4 h-4" />
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
<<<<<<< Updated upstream
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              {tab === 'runner' && (
                <ApiRunnerPage
                  configs={configs}
                  running={running}
                  logs={logs}
                  traces={traces}
                  latestRunId={completedRunId}
                  requestedScenario={requestedScenario}
                  onViewReport={() => {
                    if (completedRunId) loadReportById(completedRunId);
                    setTab('results');
                  }}
                  onRunTest={handleRunTest}
                  onStopTest={handleStopTest}
                  onSaveApi={handleSaveApi}
                />
              )}
              {tab === 'guide' && (
                <TestGuidePage
                  onUseScenario={(type) => {
                    setRequestedScenario({ type, ts: Date.now() });
                    setTab('runner');
                  }}
                />
              )}
              {tab === 'results' && <ResultsDashboardPage report={activeReport} darkMode={darkMode} />}
              {tab === 'ratelimit' && <RateLimitManagerPage />}
              {tab === 'database' && <DatabaseSeedPage configs={configs} onRefreshConfigs={loadConfigs} />}
              {tab === 'reports' && <ReportsBrowserPage />}
              {tab === 'history' && (
                <HistoryPage
                  runs={runs}
                  onSelectRun={async (runId) => {
                    await loadReportById(runId);
                    setTab('results');
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
=======
          {completedRunId && tab === 'runner' && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Test completed ({completedRunId}). Your form inputs are preserved.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { setCompletedRunId(null); setTab('results'); }}
                  className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  View Report &rarr;
                </button>
                <button
                  type="button"
                  onClick={() => setCompletedRunId(null)}
                  className="text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Keep ApiRunnerPage always mounted so tab switches and test completion never wipe form inputs or console */}
          <div className={tab === 'runner' ? 'block' : 'hidden'}>
            <ApiRunnerPage
              configs={configs}
              running={running}
              logs={logs}
              onRunTest={handleRunTest}
              onStopTest={handleStopTest}
              onSaveApi={handleSaveApi}
            />
          </div>

          {tab !== 'runner' && (
            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
              >
                {tab === 'results' && <ResultsDashboardPage report={activeReport} darkMode={darkMode} />}
                {tab === 'database' && <DatabaseSeedPage configs={configs} onRefreshConfigs={loadConfigs} />}
                {tab === 'history' && (
                  <HistoryPage
                    runs={runs}
                    onSelectRun={async (runId) => {
                      await loadReportById(runId);
                      setTab('results');
                    }}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
>>>>>>> Stashed changes
        </main>
      </div>
    </div>
  );
}
