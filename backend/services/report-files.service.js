'use strict';

/**
 * Browses the generated report files on disk.
 *
 * Files are stored as reports/<testType>/<apiName>/<runId>.{html,json,csv}.
 * The browser shows them API-first (API -> test type -> runs), which is only a different
 * view of the same folders; nothing is moved on disk.
 */

const fs = require('fs');
const path = require('path');

const REPORTS_DIR = path.resolve(__dirname, '..', '..', 'load-testing', 'reports');
// Folders that hold other outputs and are not test-type folders.
const RESERVED_DIRS = new Set(['html', 'json', 'csv', 'history', 'raw']);
const ALLOWED_EXT = new Set(['.html', '.json', '.csv', '.pdf']);

function toRelative(fullPath) {
  return path.relative(REPORTS_DIR, fullPath).split(path.sep).join('/');
}

// Result per run ID from history.json (PASS/FAIL and the time it was recorded), if present.
function readHistoryIndex() {
  const index = new Map();
  const historyPath = path.join(REPORTS_DIR, 'history', 'history.json');
  if (!fs.existsSync(historyPath)) return index;
  try {
    const history = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
    for (const r of history.runs || []) {
      index.set(r.runId, { finalResult: r.finalResult || null, executedAt: r.executedAt || null });
    }
  } catch (_) {}
  return index;
}

function listReportTree() {
  if (!fs.existsSync(REPORTS_DIR)) return { apis: [] };
  const history = readHistoryIndex();

  const apis = new Map();
  for (const testDirent of fs.readdirSync(REPORTS_DIR, { withFileTypes: true })) {
    if (!testDirent.isDirectory() || RESERVED_DIRS.has(testDirent.name)) continue;
    const testDir = path.join(REPORTS_DIR, testDirent.name);

    for (const apiDirent of fs.readdirSync(testDir, { withFileTypes: true })) {
      if (!apiDirent.isDirectory()) continue;
      const apiDir = path.join(testDir, apiDirent.name);

      const runs = new Map();
      for (const file of fs.readdirSync(apiDir)) {
        const ext = path.extname(file).toLowerCase();
        if (!ALLOWED_EXT.has(ext)) continue;
        const runId = path.basename(file, ext);
        const run = runs.get(runId) || { runId, files: {}, ...(history.get(runId) || {}) };
        run.files[ext.slice(1)] = toRelative(path.join(apiDir, file));
        runs.set(runId, run);
      }

      if (!apis.has(apiDirent.name)) apis.set(apiDirent.name, { api: apiDirent.name, tests: [] });
      apis.get(apiDirent.name).tests.push({
        testType: testDirent.name,
        runs: [...runs.values()].sort((a, b) => b.runId.localeCompare(a.runId)),
      });
    }
  }

  for (const entry of apis.values()) {
    entry.tests.sort((a, b) => a.testType.localeCompare(b.testType));
  }
  return { apis: [...apis.values()].sort((a, b) => a.api.localeCompare(b.api)) };
}

// Resolves a relative path from the tree to a real file, refusing anything outside the reports folder.
function resolveReportFile(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') return null;
  const full = path.resolve(REPORTS_DIR, relativePath);
  if (!full.startsWith(REPORTS_DIR + path.sep)) return null;
  if (!ALLOWED_EXT.has(path.extname(full).toLowerCase())) return null;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  return full;
}

// Deletes one run: its html/json/csv files and its entry in history.json. Refuses paths outside the reports folder.
function deleteRun(relativePath, onlyThisFile = false) {
  const anyFile = resolveReportFile(relativePath);
  if (!anyFile) return { ok: false, error: 'Report file not found' };

  if (onlyThisFile) {
    // Removes just this one file; the run's history entry is left alone.
    fs.unlinkSync(anyFile);
    return { ok: true, removed: [toRelative(anyFile)] };
  }

  const dir = path.dirname(anyFile);
  const runId = path.basename(anyFile, path.extname(anyFile));
  const removed = [];
  for (const ext of ALLOWED_EXT) {
    const file = path.join(dir, runId + ext);
    if (file.startsWith(REPORTS_DIR + path.sep) && fs.existsSync(file)) {
      fs.unlinkSync(file);
      removed.push(toRelative(file));
    }
  }

  const historyPath = path.join(REPORTS_DIR, 'history', 'history.json');
  if (fs.existsSync(historyPath)) {
    try {
      const history = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
      const before = (history.runs || []).length;
      history.runs = (history.runs || []).filter((r) => r.runId !== runId);
      if (history.runs.length !== before) {
        fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf8');
      }
    } catch (_) {
      // A broken history file is left as it is; the run files are already removed.
    }
  }

  return { ok: true, runId, removed };
}

// Deletes a whole <testType>/<apiName> folder: all its run files and their history entries.
function deleteFolder(relativeDir) {
  if (!relativeDir || typeof relativeDir !== 'string') return { ok: false, error: 'Folder not specified' };
  const full = path.resolve(REPORTS_DIR, relativeDir);
  const parts = path.relative(REPORTS_DIR, full).split(path.sep);
  // Only <testType>/<apiName> folders can be deleted this way.
  if (parts.length !== 2 || parts.some((p) => !p || p === '..') || RESERVED_DIRS.has(parts[0])) {
    return { ok: false, error: 'Only test-type/API folders can be deleted' };
  }
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) return { ok: false, error: 'Folder not found' };

  const runIds = new Set();
  for (const file of fs.readdirSync(full)) {
    const ext = path.extname(file).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) continue;
    runIds.add(path.basename(file, ext));
    fs.unlinkSync(path.join(full, file));
  }

  const historyPath = path.join(REPORTS_DIR, 'history', 'history.json');
  if (fs.existsSync(historyPath) && runIds.size) {
    try {
      const history = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
      history.runs = (history.runs || []).filter((r) => !runIds.has(r.runId));
      fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf8');
    } catch (_) {
      // Leave a broken history file alone; the run files are already removed.
    }
  }

  try {
    fs.rmdirSync(full); // only succeeds when the folder is empty
  } catch (_) {}
  return { ok: true, deletedRuns: runIds.size };
}

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
};

function contentTypeFor(filePath) {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

module.exports = {
  listReportTree,
  resolveReportFile,
  deleteRun,
  deleteFolder,
  contentTypeFor,
};
