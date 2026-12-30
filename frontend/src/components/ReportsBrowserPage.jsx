import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDialog } from './DialogProvider.jsx';
import { EmptyState } from './EmptyState.jsx';
import { FolderOpen, ChevronLeft, ChevronRight, Download, Eye, RefreshCw, Trash2 } from 'lucide-react';
import { InfoTip } from './InfoTip.jsx';

// One flat table of every report run, newest first. Columns: API, test type, date, result, files, actions.
// Data comes from /api/report-files (folders on disk: reports/<testType>/<apiName>/<runId>.{html,pdf,json,csv}).

const FORMATS = ['html', 'pdf', 'json', 'csv'];
const PAGE_SIZE_OPTIONS = [10, 25, 50];
const DEFAULT_PAGE_SIZE = 10;

// Compact page list with ellipses, e.g. [0, '…', 4, 5, 6, '…', 19] (0-based page indexes).
function pageItems(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i);
  const set = new Set([0, total - 1, current - 1, current, current + 1]);
  if (current <= 2) [1, 2, 3].forEach((i) => set.add(i));
  if (current >= total - 3) [total - 2, total - 3, total - 4].forEach((i) => set.add(i));
  const nums = [...set].filter((i) => i >= 0 && i < total).sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - nums[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}

function fileUrl(relPath, download = false) {
  return `/api/report-files/file?path=${encodeURIComponent(relPath)}${download ? '&download=1' : ''}`;
}

// Run IDs end with the UTC start time, e.g. "...-2026-12-26T07-41-10-009Z".
function runTimeValue(runId) {
  const m = String(runId).match(/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-\d+Z$/);
  if (!m) return 0;
  const t = new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`).getTime();
  return Number.isNaN(t) ? 0 : t;
}

// Local date and time in dd/mm/yyyy format, e.g. "26/12/2026, 13:15:10".
function formatRunTime(runId) {
  const t = runTimeValue(runId);
  if (!t) return '';
  return new Date(t).toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

async function callApi(url, options = {}) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return body;
}

function ResultBadge({ value }) {
  const { t } = useTranslation();
  if (!value) return <span className="text-xs text-slate-500 dark:text-slate-400">—</span>;
  const pass = String(value).toUpperCase() === 'PASS';
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
        pass
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
      }`}
    >
      {t(`status.${String(value).toUpperCase()}`, { defaultValue: String(value).toUpperCase() })}
    </span>
  );
}

const btn = 'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold';

export function ReportsBrowserPage({ onStartTest }) {
  const { t } = useTranslation();
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [tree, setTree] = useState({ apis: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/report-files');
      setTree(await res.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Flatten API -> test type -> run into one list, newest first.
  const allRuns = useMemo(() => {
    const rows = [];
    for (const apiEntry of tree.apis) {
      for (const test of apiEntry.tests) {
        for (const run of test.runs) {
          rows.push({
            api: apiEntry.api,
            testType: test.testType,
            runId: run.runId,
            files: run.files,
            finalResult: run.finalResult,
            time: runTimeValue(run.runId),
          });
        }
      }
    }
    return rows.sort((a, b) => b.time - a.time);
  }, [tree]);

  // Search matches API, test type, run ID or the formatted date.
  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return allRuns;
    return allRuns.filter((r) =>
      `${r.api} ${r.testType} ${r.runId} ${formatRunTime(r.runId)}`.toLowerCase().includes(q)
    );
  }, [allRuns, q]);

  // currentPage is clamped, so deleting rows (or a smaller result set) never leaves an empty page.
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(currentPage * pageSize, currentPage * pageSize + pageSize);

  // New search or page size -> back to the first page.
  useEffect(() => {
    setPage(0);
  }, [q, pageSize]);

  const dialog = useDialog();
  const runAction = async (fn, confirmText) => {
    if (confirmText && !(await dialog.confirm({ message: confirmText, tone: 'danger' }))) return;
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const deleteFile = (relPath) =>
    runAction(
      () => callApi(`/api/report-files?path=${encodeURIComponent(relPath)}&only=1`, { method: 'DELETE' }),
      t('re.confirmDeleteFile', { path: relPath })
    );

  const deleteRun = (relPath, runId) =>
    runAction(
      () => callApi(`/api/report-files?path=${encodeURIComponent(relPath)}`, { method: 'DELETE' }),
      t('re.confirmDeleteRun', { runId })
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{t('re.reports')}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('re.latestFirst')}</p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className={`${btn} border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#18295a] px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> {t('re.refresh')}
        </button>
      </div>

      <div className="flex items-center gap-2">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('re.searchPlaceholder')}
        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#101f47] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
      />
        <InfoTip id="misc_reportsSearch" />
      </div>

      {error && <div className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</div>}

      {!loading && allRuns.length === 0 && (
        <div className="glass-card rounded-xl">
          <EmptyState icon={FolderOpen} title={t('re.noReports')} hint={t('sh.emptyHint')} actionLabel={t('sh.runTest')} onAction={onStartTest} />
        </div>
      )}
      {allRuns.length > 0 && filtered.length === 0 && (
        <div className="glass-card rounded-xl p-4 text-sm text-slate-500 dark:text-slate-400">{t('re.noMatch', { query })}</div>
      )}

      {filtered.length > 0 && (
        <div className="glass-card overflow-x-auto rounded-xl">
          <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
            <thead className="bg-slate-100/80 dark:bg-slate-950/70 text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2">{t('re.colApi')}</th>
                <th className="px-4 py-2">{t('re.colTestType')}</th>
                <th className="px-4 py-2">{t('re.colDate')}</th>
                <th className="px-4 py-2">{t('re.colResult')}</th>
                <th className="px-4 py-2">{t('re.colFiles')}</th>
                <th className="px-4 py-2 text-right">{t('re.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => {
                const anyRel = row.files.html || row.files.pdf || row.files.json || row.files.csv;
                return (
                  <tr key={row.runId} className="border-t border-slate-200/70 dark:border-slate-800 align-top hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-2 font-semibold text-slate-900 dark:text-slate-100">{row.api}</td>
                    <td className="px-4 py-2">{row.testType}</td>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      {formatRunTime(row.runId) || row.runId}
                    </td>
                    <td className="px-4 py-2">
                      <ResultBadge value={row.finalResult} />
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex flex-col gap-1">
                        {FORMATS.filter((ext) => row.files[ext]).map((ext) => {
                          const rel = row.files[ext];
                          return (
                            <div key={ext} className="flex items-center gap-1">
                              <span className="w-10 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">{ext}</span>
                              {(ext === 'html' || ext === 'pdf' || ext === 'csv' || ext === 'json') && (
                                <a href={fileUrl(rel)} target="_blank" rel="noreferrer" className={`${btn} text-sky-600 dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800`}>
                                  <Eye className="w-3 h-3" /> {t('re.view')}
                                </a>
                              )}
                              <a href={fileUrl(rel, true)} className={`${btn} text-emerald-600 dark:text-emerald-300 hover:bg-slate-100 dark:hover:bg-slate-800`}>
                                <Download className="w-3 h-3" /> {t('re.downloadBtn')}
                              </a>
                              <button type="button" onClick={() => deleteFile(rel)} className={`${btn} text-rose-600 dark:text-rose-300 hover:bg-slate-100 dark:hover:bg-slate-800`}>
                                <Trash2 className="w-3 h-3" /> {t('re.delete')}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => deleteRun(anyRel, row.runId)}
                        className={`${btn} bg-rose-500/10 dark:bg-rose-600/20 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 dark:hover:bg-rose-600/40`}
                      >
                        <Trash2 className="w-3 h-3" /> {t('re.deleteRun')}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {t('re.showing', {
                from: currentPage * pageSize + 1,
                to: Math.min((currentPage + 1) * pageSize, filtered.length),
                total: filtered.length,
              })}
            </span>
            <label className="inline-flex items-center gap-1.5">
              <span>{t('re.rowsPerPage')}</span><InfoTip id="misc_reportsPageSize" />
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#18295a] px-1.5 py-1 text-slate-700 dark:text-slate-200"
              >
                {PAGE_SIZE_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {totalPages > 1 && (
            <nav aria-label={t('re.pagination')} className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage === 0}
                className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#18295a] px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3 h-3" /> {t('re.previous')}
              </button>
              {pageItems(currentPage, totalPages).map((item, idx) =>
                item === '…' ? (
                  <span key={`gap-${idx}`} className="px-1.5 select-none">…</span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPage(item)}
                    aria-current={item === currentPage ? 'page' : undefined}
                    aria-label={t('re.page', { n: item + 1 })}
                    className={`min-w-[28px] rounded-md border px-2 py-1 font-semibold ${
                      item === currentPage
                        ? 'border-blue-500 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#18295a] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {item + 1}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage >= totalPages - 1}
                className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#18295a] px-2 py-1 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t('re.next')} <ChevronRight className="w-3 h-3" />
              </button>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
