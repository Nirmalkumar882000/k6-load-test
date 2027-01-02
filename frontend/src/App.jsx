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
  FolderPlus,
  Gauge,
  Server,
} from 'lucide-react';
import { ApiRunnerPage } from './components/ApiRunnerPage.jsx';
import { DistributedTestingPage } from './components/DistributedTestingPage.jsx';
import { TestGuidePage } from './components/TestGuidePage.jsx';
import { ResultsDashboardPage } from './components/ResultsDashboardPage.jsx';
import { DatabaseSeedPage } from './components/DatabaseSeedPage.jsx';
import { HistoryPage } from './components/HistoryPage.jsx';
import { ReportsBrowserPage } from './components/ReportsBrowserPage.jsx';
import { RateLimitManagerPage } from './components/RateLimitManagerPage.jsx';
import { ProjectsPage } from './components/ProjectsPage.jsx';
import { LanguageSwitcher } from './components/LanguageSwitcher.jsx';
import { useDialog } from './components/DialogProvider.jsx';
import { PageIntro } from './components/PageIntro.jsx';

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
  const [traces, setTraces] = useState([]);
  const [liveStats, setLiveStats] = useState(null);
  const [livePoints, setLivePoints] = useState([]);
  const [completedRunId, setCompletedRunId] = useState(null);
  const [requestedScenario, setRequestedScenario] = useState(null);

  const RESULT_TABS = ['results', 'history', 'reports'];

  const NAV_SECTIONS = [
    {
      group: `1. ${t('nav.groupSetup')}`,
      items: [
        { id: 'projects', label: t('nav.projects'), icon: FolderPlus },
        { id: 'database', label: t('nav.database'), icon: Database },
      ],
    },
    {
      group: `2. ${t('nav.groupRun')}`,
      items: [
        { id: 'runner', label: t('nav.runnerShort'), icon: PlayCircle },
        { id: 'distributed', label: t('nav.distributed'), icon: Server },
        { id: 'ratelimit', label: t('nav.ratelimitShort'), icon: Gauge },
      ],
    },
    {
      group: `3. ${t('nav.groupResults')}`,
      items: [{ id: 'results', label: t('nav.resultsHub'), icon: Activity, matches: RESULT_TABS }],
    },
    {
      group: t('nav.groupHelp'),
      items: [{ id: 'guide', label: t('nav.testGuide'), icon: BookOpen }],
    },
  ];

  const RESULT_TAB_META = [
    { id: 'results', label: t('nav.results'), icon: Activity },
    { id: 'history', label: t('nav.history'), icon: History },
    { id: 'reports', label: t('nav.reports'), icon: FolderOpen },
  ];

  const PAGE_TITLES = {
    reports: { title: t('pages.reportsTitle'), subtitle: t('pages.reportsSub') },
    runner: { title: t('pages.runnerTitle'), subtitle: t('pages.runnerSub') },
    distributed: { title: t('pages.distributedTitle'), subtitle: t('pages.distributedSub') },
    projects: { title: t('pages.projectsTitle'), subtitle: t('pages.projectsSub') },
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
      if (line.includes('[K6_STATS]')) {
        try {
          const parsed = JSON.parse(line.slice(line.indexOf('[K6_STATS]') + 10).trim());
          setLiveStats({
            total: parsed.total,
            failed: parsed.failed,
            avgMs: parsed.avgMs,
            p95Ms: parsed.p95Ms,
          });
          if (parsed.point) {
            setLivePoints((prev) => {
              const idx = prev.findIndex((p) => p.second === parsed.point.second);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = parsed.point;
                return next;
              }
              return [...prev, parsed.point].slice(-600);
            });
          }
        } catch (_) {}
        return;
      }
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
    setLiveStats(null);
    setLivePoints([]);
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

  const dialog = useDialog();
  const handleSaveApi = async (payload) => {
    const res = await fetch('/api/configs/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await loadConfigs();
      await dialog.notify({ message: t('runner.savedSuccess', { id: payload.id, channel: payload.channel }), tone: 'success' });
    }
  };

  const currentMeta = PAGE_TITLES[tab] || PAGE_TITLES.runner;
  const userCount = configs?.users?.count ?? 0;

  return (
    <div className="min-h-screen flex app-bg bg-[#F4F6FA] dark:bg-[#0d1a3a] text-slate-900 dark:text-slate-100 transition-colors duration-300">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 md:sticky md:top-0 md:h-screen overflow-y-auto ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
          } ${sidebarCollapsed ? 'md:w-20' : 'w-68'
          } app-sidebar bg-[#0c1836]/95 backdrop-blur-xl text-slate-100 flex flex-col justify-between border-r border-indigo-500/20 transition-all duration-200 shrink-0 print:hidden`}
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
              title={sidebarCollapsed ? t('sh.expandSidebar') : t('sh.collapseSidebar')}
              aria-label={sidebarCollapsed ? t('sh.expandSidebar') : t('sh.collapseSidebar')}
              className="hidden md:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setMobileMenuOpen(false)}
              aria-label={t('sh.closeMenu')}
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
                    const active = item.matches ? item.matches.includes(tab) : tab === item.id;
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
        <header className="app-header h-16 bg-white/80 dark:bg-[#0c1836]/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-indigo-500/20 px-4 sm:px-6 flex items-center justify-between gap-2 sticky top-0 z-20 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t('sh.openMenu')}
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
              className="p-2 rounded-full border border-slate-200 dark:border-indigo-500/25 bg-white dark:bg-[#101f47]/80 text-slate-700 dark:text-indigo-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                loadConfigs();
                loadHistory();
              }}
              title={t('header.refresh')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 dark:border-indigo-500/25 bg-white dark:bg-[#101f47]/80 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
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
          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
            >
              <PageIntro
                key={`intro-${RESULT_TABS.includes(tab) ? 'results' : tab}`}
                id={RESULT_TABS.includes(tab) ? 'results' : tab}
                text={t(`intro.${RESULT_TABS.includes(tab) ? 'results' : tab}`, { defaultValue: '' })}
                nextLabel={['projects', 'database', 'ratelimit'].includes(tab) ? t('intro.toProjects') : null}
                onNext={() => setTab('runner')}
              />
              {RESULT_TABS.includes(tab) && (
                <div className="mb-5 inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#101f47]/80 border border-slate-200 dark:border-indigo-500/20 shadow-sm">
                  {RESULT_TAB_META.map((rt) => {
                    const RIcon = rt.icon;
                    const on = tab === rt.id;
                    return (
                      <button
                        key={rt.id}
                        onClick={() => setTab(rt.id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition ${on
                          ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                      >
                        <RIcon className="w-4 h-4" /> {rt.label}
                      </button>
                    );
                  })}
                </div>
              )}
              {tab === 'runner' && (
                <ApiRunnerPage
                  configs={configs}
                  running={running}
                  logs={logs}
                  traces={traces}
                  liveStats={liveStats}
                  livePoints={livePoints}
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
              {tab === 'distributed' && (
                <DistributedTestingPage
                  onRunCompleted={async (runId) => {
                    await loadHistory();
                    await loadReportById(runId);
                  }}
                  onViewReport={async (runId) => {
                    await loadReportById(runId);
                    setTab('results');
                  }}
                />
              )}
              {tab === 'projects' && <ProjectsPage />}
              {tab === 'guide' && (
                <TestGuidePage
                  onUseScenario={(type) => {
                    setRequestedScenario({ type, ts: Date.now() });
                    setTab('runner');
                  }}
                />
              )}
              {tab === 'results' && <ResultsDashboardPage report={activeReport} darkMode={darkMode} onStartTest={() => setTab('runner')} />}
              {tab === 'ratelimit' && <RateLimitManagerPage onStartTest={() => setTab('runner')} />}
              {tab === 'database' && <DatabaseSeedPage configs={configs} onRefreshConfigs={loadConfigs} />}
              {tab === 'reports' && <ReportsBrowserPage onStartTest={() => setTab('runner')} />}
              {tab === 'history' && (
                <HistoryPage
                  runs={runs}
                  onStartTest={() => setTab('runner')}
                  onSelectRun={async (runId) => {
                    await loadReportById(runId);
                    setTab('results');
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
