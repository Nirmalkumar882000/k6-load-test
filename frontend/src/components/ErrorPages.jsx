import React from 'react';
import i18n from '../i18n';
import { AlertTriangle, Compass, RefreshCw, Home } from 'lucide-react';

const tt = (k, o) => i18n.t(k, o);

function applyTheme() {
  try {
    const dark = localStorage.getItem('k6-theme') !== 'light';
    document.documentElement.classList.toggle('dark', dark);
  } catch { /* ignore */ }
}

function Shell({ icon: Icon, tone, code, title, text, children }) {
  const toneCls = tone === 'rose'
    ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
    : 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300';
  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-slate-50 dark:bg-[#0a1430] text-slate-900 dark:text-white">
      <div className="w-full max-w-lg text-center rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0f1c3f] shadow-xl p-8 sm:p-10">
        <span className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center ${toneCls}`}>
          <Icon className="w-8 h-8" />
        </span>
        {code && <div className="mt-5 text-6xl font-black tracking-tight text-blue-600 dark:text-blue-300">{code}</div>}
        <h1 className="mt-3 text-xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{text}</p>
        {children}
      </div>
    </div>
  );
}

const btnPrimary = 'inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold shadow cursor-pointer';
const btnGhost = 'inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer';

/** Shown for any address other than "/" (the app has a single page). */
export function NotFoundPage() {
  applyTheme();
  const path = `${window.location.pathname}${window.location.search}`;
  return (
    <Shell icon={Compass} code="404" title={tt('sh.nfTitle')} text={tt('sh.nfText')}>
      <p className="mt-3 inline-block max-w-full break-all rounded-lg bg-slate-100 dark:bg-white/5 px-3 py-1.5 font-mono text-xs text-slate-600 dark:text-slate-300">{path}</p>
      <div className="mt-6 flex justify-center">
        <a href="/" className={btnPrimary}><Home className="w-4 h-4" /> {tt('sh.goHome')}</a>
      </div>
    </Shell>
  );
}

/** Catches a crash in any component so the whole screen never goes blank. */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Keep the details in the console for debugging.
    console.error('UI crashed:', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    applyTheme();
    return (
      <Shell icon={AlertTriangle} tone="rose" title={tt('sh.errTitle')} text={tt('sh.errText')}>
        <details className="mt-4 text-left rounded-lg bg-slate-100 dark:bg-white/5 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          <summary className="cursor-pointer font-semibold">{tt('sh.errDetails')}</summary>
          <pre className="mt-2 whitespace-pre-wrap break-words font-mono">{String(error?.message || error)}</pre>
        </details>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => this.setState({ error: null })} className={btnGhost}>
            <RefreshCw className="w-4 h-4" /> {tt('sh.tryAgain')}
          </button>
          <button type="button" onClick={() => window.location.assign('/')} className={btnPrimary}>
            <Home className="w-4 h-4" /> {tt('sh.reload')}
          </button>
        </div>
      </Shell>
    );
  }
}
