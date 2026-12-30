import React, { useEffect, useState } from 'react';
import { Search, FolderPlus, Pencil, Trash2, Lock, ArrowLeft, Globe, KeyRound, Route, ListTree, Info, Upload } from 'lucide-react';
import fleetmateEndpoints from '../data/fleetmate-endpoints.json';
import { BODY_STEPS, bodiesFor } from '../data/login-bodies';
import projectEnvironments from '../data/project-environments.json';
import { importEndpoints, rowsToLines } from '../utils/endpointImport.js';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useDialog } from './DialogProvider.jsx';
import { InfoTip } from './InfoTip.jsx';

// Translate outside React components (module-level helpers); the page re-renders on language change via useTranslation.
const T = (k, o) => i18n.t('pr.' + k, o);
const ENV_HINT = { dev: 'envDev', uat: 'envUat', staging: 'envStaging', production: 'envProduction' };
const TOKEN_KEY = { bearer: 'tokBearer', cookie: 'tokCookie', session: 'tokSession' };
const pathLabel = (f) => T(`path_${f.key}`);
const bodyLabel = (st) => T(`body_${st.key}`);

// Environments every project can define. The user gives one base URL for each one they use.
export const ENVIRONMENTS = [
  { id: 'dev', label: 'Dev', hint: 'Development server', dot: 'bg-sky-500' },
  { id: 'uat', label: 'UAT', hint: 'User acceptance testing', dot: 'bg-indigo-500' },
  { id: 'staging', label: 'Staging', hint: 'Pre-production', dot: 'bg-amber-500' },
  { id: 'production', label: 'Production', hint: 'Live. Load test only with written approval', dot: 'bg-rose-500' },
];

const PATH_FIELDS = [
  { key: 'otpRequest', label: 'Send OTP (required)', placeholder: '/api/v1/auth/otp/request', loginType: 'otp' },
  { key: 'otpVerify', label: 'Verify OTP (required)', placeholder: '/api/v1/auth/otp/verify', loginType: 'otp' },
  { key: 'emailLogin', label: 'Email & password login (required)', placeholder: '/api/v1/auth/login', loginType: 'email' },
  { key: 'protected', label: 'Protected request, e.g. current user (required)', placeholder: '/api/v1/auth/me', loginType: 'both' },
  { key: 'dashboard', label: 'Dashboard (optional)', placeholder: '/api/v1/dashboard/stats', loginType: 'otp' },
  { key: 'refresh', label: 'Refresh token (optional)', placeholder: '/api/v1/auth/token/refresh', loginType: 'both' },
];

const LOGIN_TYPES = [
  { id: 'otp', labelKey: 'loginOtp', hintKey: 'loginOtpHint' },
  { id: 'email', labelKey: 'loginEmail', hintKey: 'loginEmailHint' },
];

const TOKEN_TYPES = [
  { id: 'bearer', labelKey: 'tokBearer', hintKey: 'tokBearerHint' },
  { id: 'cookie', labelKey: 'tokCookie', hintKey: 'tokCookieHint' },
  { id: 'session', labelKey: 'tokSession', hintKey: 'tokSessionHint' },
];

// Names offered in the Create project dropdown. "Other" lets the user type any other name.
const PROJECT_NAMES = ['Fleet Mate', 'Velaan Cargo', 'Poult Mate', 'Velaan Bay', 'Agent Portal', 'Kattuman', 'Velaan Herd'];
const OTHER = '__other__';


const EXAMPLE_ENDPOINTS = ['GET /api/v1/users | users', 'POST /api/v1/orders | orders', 'GET /api/v1/orders/:id | orders'].join('\n');

const EMPTY_FORM = {
  id: '',
  name: '',
  loginType: '', // chosen by the user, nothing is pre-selected
  tokenHandling: '',
  environments: {},
  paths: {},
  bodies: bodiesFor(null),
  endpointsText: '',
};

// One endpoint per line:  METHOD /path | module   (method and module are optional)
function parseEndpoints(text) {
  const out = [];
  for (const rawLine of String(text || '').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const [left, mod] = line.split('|').map((s) => s.trim());
    const parts = left.split(/\s+/);
    // Methods the load tool cannot send (HEAD, OPTIONS, ...) are skipped instead of becoming a bad path.
    if (parts.length > 1 && /^(HEAD|OPTIONS|TRACE|CONNECT)$/i.test(parts[0])) continue;
    let method = 'GET';
    let target = parts[0];
    if (parts.length > 1 && /^(GET|POST|PUT|PATCH|DELETE)$/i.test(parts[0])) {
      method = parts[0].toUpperCase();
      target = parts[1];
    }
    // A full URL is accepted too: only the path is kept, the base URL comes from the environment.
    target = target.replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
    if (!target.startsWith('/')) target = `/${target}`;
    out.push({ method, path: target, module: mod || '' });
  }
  return out;
}

// Fleet Mate's built-in catalogue lives in a frontend file, not in the saved profile.
// Merge it with the saved endpoints (no duplicates) so the edit form shows everything.
function withBuiltIn(p) {
  const saved = Array.isArray(p.endpoints) ? p.endpoints : [];
  if (p.id !== 'fleetmate') return saved;
  const seen = new Set();
  const out = [];
  const add = (e) => {
    const key = `${String(e.method).toUpperCase()} ${e.path}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(e);
  };
  fleetmateEndpoints.forEach((e) =>
    add({ method: e.method, path: String(e.url).replace(/^https?:\/\/[^/]+/i, ''), module: e.module })
  );
  saved.forEach(add);
  return out;
}

function endpointsToText(list) {
  return (Array.isArray(list) ? list : [])
    .map((e) => `${e.method} ${e.path}${e.module && e.module !== 'general' ? ` | ${e.module}` : ''}`)
    .join('\n');
}

// ---------- Checks and error messages ----------

// A base URL: http(s) only, no username/password, no query string or #fragment. Empty is allowed (not set).
function validateEnvUrl(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  let u;
  try {
    u = new URL(text);
  } catch {
    return T('vBadUrl');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return T('vProto');
  if (u.username || u.password) return T('vCreds');
  if (u.search || u.hash) return T('vOrigin');
  return '';
}

// A login path: starts with /, no spaces. Empty is allowed.
function validatePathValue(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (!text.startsWith('/')) return T('vPathSlash');
  if (/\s/.test(text)) return T('vPathSpace');
  if (/^\/https?:/i.test(text) || /^https?:/i.test(text)) return T('vPathFull');
  return '';
}

// Checks the "one API per line" text. Returns the lines that cannot be used, with the reason.
function checkEndpointLines(text) {
  const problems = [];
  String(text || '')
    .split('\n')
    .forEach((rawLine, i) => {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) return;
      const [left] = line.split('|').map((s) => s.trim());
      const parts = left.split(/\s+/);
      const first = parts[0];
      const isVerb = /^[A-Za-z]+$/.test(first) && parts.length > 1;
      if (isVerb && !/^(GET|POST|PUT|PATCH|DELETE)$/i.test(first)) {
        problems.push({ line: i + 1, text: line, msg: T('vVerb', { verb: first }) });
        return;
      }
      const target = isVerb ? parts[1] : first;
      const extra = isVerb ? parts.slice(2) : parts.slice(1);
      if (!target) {
        problems.push({ line: i + 1, text: line, msg: T('vNoPath') });
        return;
      }
      if (extra.length) {
        problems.push({ line: i + 1, text: line, msg: T('vExtra') });
        return;
      }
      const path = target.replace(/^https?:\/\/[^/]+/i, '');
      if (/[<>"'`\\]/.test(path)) problems.push({ line: i + 1, text: line, msg: T('vChars') });
      else if (path.length > 300) problems.push({ line: i + 1, text: line, msg: T('vLong') });
    });
  return problems;
}

// Reads a JSON reply and turns the usual failures into plain messages.
async function readReply(res) {
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status === 404 && (!data || /route not found/i.test(data.error || ''))) {
    throw new Error(T('eOldBackend'));
  }
  if (!data) throw new Error(T('eUnexpected', { status: res.status }));
  return data;
}

function friendlyError(err, fallback, t) {
  const msg = (err && err.message) || '';
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return T('eUnreachable');
  }
  return msg || fallback;
}

const inputCls =
  'w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#0c1a40] text-slate-900 dark:text-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500';
const monoCls = `${inputCls} font-mono text-xs`;
const labelCls = 'block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5';

function Section({ number, icon: Icon, title, subtitle, done = false, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#122450] shadow-sm overflow-hidden">
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-slate-100 dark:border-white/5 bg-slate-50/80 dark:bg-white/[0.03]">
        <span
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold shrink-0 ${
            done ? 'bg-emerald-500 text-white' : 'bg-indigo-600 text-white'
          }`}
        >
          {done ? '✓' : number}
        </span>
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Icon className="w-4 h-4 text-indigo-500" /> {title}
          </h3>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function ChoiceCards({ options, value, onChange }) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`text-left rounded-xl border px-4 py-3 transition cursor-pointer ${
              active
                ? 'border-indigo-500 bg-indigo-600/10 ring-2 ring-indigo-500/40'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:border-indigo-400/60'
            }`}
          >
            <div className={`text-sm font-bold ${active ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-100'}`}>
              {T(opt.labelKey)}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{T(opt.hintKey)}</div>
          </button>
        );
      })}
    </div>
  );
}

export function ProjectsPage() {
  const { t } = useTranslation(); // subscribes to language changes; T() reads the active language
  const [profiles, setProfiles] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState(null); // null = table only, object = create / edit form
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [customName, setCustomName] = useState(false);
  const [search, setSearch] = useState('');
  const [fLogin, setFLogin] = useState('');
  const [fToken, setFToken] = useState('');
  const [fEnv, setFEnv] = useState('');
  const [epMode, setEpMode] = useState('type'); // how endpoints are added: type | file | url
  const [customEnv, setCustomEnv] = useState({}); // env id -> true while the user types its URL by hand
  const [importUrl, setImportUrl] = useState('');
  const [importMsg, setImportMsg] = useState(null); // { ok, text }
  const [importing, setImporting] = useState(false);

  // Adds the imported APIs to the textarea, skipping the ones already listed.
  const applyImport = (text) => {
    try {
      const { rows, format } = importEndpoints(text);
      if (!rows.length) {
        setImportMsg({ ok: false, text: T('eNoApis', { format }) });
        return;
      }
      const existing = new Set(parseEndpoints(form.endpointsText).map((e) => `${e.method} ${e.path}`));
      const fresh = rows.filter((r, i) => {
        const key = `${r.method} ${r.path}`;
        if (existing.has(key)) return false;
        existing.add(key);
        return true;
      });
      const joined = [form.endpointsText.trim(), ...rowsToLines(fresh)].filter(Boolean).join('\n');
      setForm((f) => ({ ...f, endpointsText: joined }));
      setImportMsg({ ok: true, text: T('iFound', { format, found: rows.length, added: fresh.length }) });
    } catch (err) {
      setImportMsg({ ok: false, text: err.message });
    }
  };

  const importFromFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImportMsg({ ok: false, text: T('eFile5') });
      return;
    }
    applyImport(await file.text());
  };

  const importFromUrl = async () => {
    setImporting(true);
    setImportMsg(null);
    try {
      const res = await fetch(`/api/auth-profiles/fetch-spec?url=${encodeURIComponent(importUrl.trim())}`);
      const data = await readReply(res);
      if (!res.ok || !data.ok) {
        setImportMsg({ ok: false, text: data.error || T('eFetch') });
        return;
      }
      applyImport(data.text);
    } catch (err) {
      setImportMsg({ ok: false, text: friendlyError(err, T('eFetch')) });
    } finally {
      setImporting(false);
    }
  };

  const [loadError, setLoadError] = useState('');
  const [saveOk, setSaveOk] = useState('');
  const [pageNotice, setPageNotice] = useState(''); // errors from actions on the table (delete)

  const load = () => {
    setLoadError('');
    return fetch('/api/auth-profiles')
      .then(readReply)
      .then((d) => {
        if (!Array.isArray(d.profiles)) throw new Error(T('eListForm'));
        setProfiles(d.profiles);
      })
      .catch((err) => {
        setProfiles([]);
        setLoadError(friendlyError(err, T('eLoad')));
      })
      .finally(() => setLoaded(true));
  };

  useEffect(() => {
    load();
  }, []);

  const startCreate = () => {
    setError('');
    setCustomName(false);
    setCustomEnv({});
    setEpMode('type');
    setImportMsg(null);
    setForm({ ...EMPTY_FORM, environments: {}, paths: {}, bodies: bodiesFor(null) });
  };

  const startEdit = (p) => {
    setError('');
    setCustomEnv({});
    setEpMode('type');
    setImportMsg(null);
    setForm({
      id: p.id,
      name: p.name,
      loginType: p.loginType === 'email' ? 'email' : 'otp',
      tokenHandling: p.tokenHandling || 'bearer',
      environments: Object.fromEntries(Object.entries(p.environments || {}).map(([k, v]) => [k, (v && v.baseUrl) || ''])),
      paths: { ...(p.paths || {}) },
      bodies: bodiesFor(p),
      endpointsText: endpointsToText(withBuiltIn(p)),
    });
  };

  const setEnv = (key, value) => setForm((f) => ({ ...f, environments: { ...f.environments, [key]: value } }));
  const setBody = (key, field, value) =>
    setForm((f) => ({ ...f, bodies: { ...f.bodies, [key]: { ...(f.bodies || {})[key], [field]: value } } }));
  const setPathValue = (key, value) => setForm((f) => ({ ...f, paths: { ...f.paths, [key]: value } }));

  const save = async () => {
    setError('');
    setSaveOk('');
    if (!form.name.trim()) return setError(T('sName'));
    if (!form.loginType) return setError(T('sLogin'));
    if (!form.tokenHandling) return setError(T('sToken'));
    const filledEnvs = Object.values(form.environments).filter((v) => String(v || '').trim());
    if (!filledEnvs.length) return setError(T('sEnv'));
    const badEnv = ENVIRONMENTS.find((e) => validateEnvUrl(form.environments[e.id]));
    if (badEnv) return setError(T('sUrlLabel', { label: badEnv.label, msg: validateEnvUrl(form.environments[badEnv.id]) }));
    const badPath = PATH_FIELDS.find((f) => validatePathValue(form.paths[f.key]));
    if (badPath) return setError(`${pathLabel(badPath)}: ${validatePathValue(form.paths[badPath.key])}`);
    for (const st of BODY_STEPS.filter((x) => !form.loginType || x.loginType === 'both' || x.loginType === form.loginType)) {
      for (const [field, label] of [['payload', T('reqBodyShort')], ['extract', T('extractShort')]]) {
        const text = String(((form.bodies || {})[st.key] || {})[field] || '').trim();
        if (!text) continue;
        try {
          JSON.parse(text);
        } catch {
          return setError(T('sNotJson', { step: bodyLabel(st), field: label }));
        }
      }
    }
    const badLines = checkEndpointLines(form.endpointsText);
    if (badLines.length) return setError(T('sEpLine', { line: badLines[0].line, msg: badLines[0].msg }) + (badLines.length > 1 ? T('sEpMore', { n: badLines.length - 1 }) : ''));
    setSaving(true);
    try {
      const body = {
        id: form.id || undefined,
        name: form.name,
        loginType: form.loginType,
        tokenHandling: form.tokenHandling,
        environments: Object.fromEntries(Object.entries(form.environments).map(([k, v]) => [k, { baseUrl: v }])),
        paths: form.paths,
        bodies: form.bodies,
        endpoints: parseEndpoints(form.endpointsText),
      };
      const res = await fetch('/api/auth-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await readReply(res);
      if (!res.ok || !data.ok) {
        setError(data.error || T('eSave'));
        return;
      }
      const sent = body.endpoints.length;
      const kept = Array.isArray(data.profile && data.profile.endpoints) ? data.profile.endpoints.length : sent;
      const left = sent - kept;
      setSaveOk(
        T('savedOk', { name: body.name, kept }) +
          (left > 0 ? T('savedLeft', { left }) : '') +
          '.'
      );
      setForm(null);
      await load();
    } catch (err) {
      setError(friendlyError(err, T('eSave')));
    } finally {
      setSaving(false);
    }
  };

  const dialog = useDialog();
  const remove = async (p) => {
    if (!(await dialog.confirm({ message: T('confirmDelete', { name: p.name }), tone: 'danger' }))) return;
    setPageNotice('');
    try {
      const res = await fetch(`/api/auth-profiles?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      const data = await readReply(res);
      if (!res.ok || !data.ok) {
        setPageNotice(data.error || T('eDelete'));
        return;
      }
      await load();
    } catch (err) {
      setPageNotice(friendlyError(err, T('eDelete')));
    }
  };

  const endpointCount = (p) =>
    (Array.isArray(p.endpoints) ? p.endpoints.length : 0) + (p.id === 'fleetmate' ? fleetmateEndpoints.length : 0);

  // Search matches the name, id and every saved environment URL. The filters narrow it further.
  const visibleProfiles = profiles.filter((p) => {
    const term = search.trim().toLowerCase();
    if (term) {
      const hay = [p.name, p.id, ...Object.values(p.environments || {}).map((e) => (e && e.baseUrl) || '')].join(' ').toLowerCase();
      if (!hay.includes(term)) return false;
    }
    if (fLogin && (p.loginType === 'email' ? 'email' : 'otp') !== fLogin) return false;
    if (fToken && (p.tokenHandling || 'bearer') !== fToken) return false;
    if (fEnv && !(p.environments && p.environments[fEnv] && p.environments[fEnv].baseUrl)) return false;
    return true;
  });

  const parsedEndpointCount = form ? parseEndpoints(form.endpointsText).length : 0;
  const filledEnvCount = form ? ENVIRONMENTS.filter((e) => (form.environments[e.id] || '').trim()).length : 0;

  return (
    <div className="space-y-6">
      {!form && (
        <div className="glass-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">{T('projects')}</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {T('projectsIntro')}
              </p>
            </div>
            <button
              type="button"
              onClick={startCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm shadow-indigo-500/20 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" /> {T('createProject')}
            </button>
          </div>

          {loadError && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-xs px-4 py-3">
              <span>{loadError}</span>
              <button type="button" onClick={load} className="px-3 py-1 rounded-lg border border-red-300 dark:border-red-400/40 font-bold cursor-pointer">
                {T('retry')}
              </button>
            </div>
          )}
          {saveOk && (
            <div className="mb-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold px-4 py-3">{saveOk}</div>
          )}
          {pageNotice && (
            <div className="mb-3 rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-xs px-4 py-3">{pageNotice}</div>
          )}

          {profiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  className={`${inputCls} pl-9 !py-2 !text-xs`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={T('searchPh')}
                />
              </div>
              <InfoTip id="prj_filterSearch" className="!ml-0" />
              <select className={`${inputCls} !w-auto !py-2 !text-xs`} value={fLogin} onChange={(e) => setFLogin(e.target.value)} aria-label={T('loginType')}>
                <option value="">{T('allLogin')}</option>
                <option value="otp">{T('loginOtp')}</option>
                <option value="email">{T('loginEmail')}</option>
              </select>
              <InfoTip id="prj_filterLogin" className="!ml-0" />
              <select className={`${inputCls} !w-auto !py-2 !text-xs`} value={fToken} onChange={(e) => setFToken(e.target.value)} aria-label={T('tokenHandling')}>
                <option value="">{T('allToken')}</option>
                <option value="bearer">{T('tokBearer')}</option>
                <option value="cookie">{T('tokCookie')}</option>
                <option value="session">{T('tokSession')}</option>
              </select>
              <InfoTip id="prj_filterToken" className="!ml-0" />
              <select className={`${inputCls} !w-auto !py-2 !text-xs`} value={fEnv} onChange={(e) => setFEnv(e.target.value)} aria-label={T('environment')}>
                <option value="">{T('anyEnv')}</option>
                {ENVIRONMENTS.map((env) => (
                  <option key={env.id} value={env.id}>
                    {T('hasEnvUrl', { env: env.label })}
                  </option>
                ))}
              </select>
              <InfoTip id="prj_filterEnv" className="!ml-0" />
              {(search || fLogin || fToken || fEnv) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setFLogin('');
                    setFToken('');
                    setFEnv('');
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold cursor-pointer"
                >
                  {T('clear')}
                </button>
              )}
              <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-auto">
                {T('showingOf', { shown: visibleProfiles.length, total: profiles.length })}
              </span>
            </div>
          )}

          {profiles.length > 0 && visibleProfiles.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-10 text-center">
              <Search className="w-7 h-7 mx-auto text-slate-400 mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{T('noMatch')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{T('noMatchHint')}</p>
            </div>
          )}

          {loaded && profiles.length === 0 && !loadError && (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 py-12 text-center">
              <FolderPlus className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{T('noProjects')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{T('noProjectsHint')}</p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4">
            {visibleProfiles.map((p) => {
              const urlCount = ENVIRONMENTS.filter((env) => p.environments && p.environments[env.id] && p.environments[env.id].baseUrl).length;
              const initials = p.name
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase();
              return (
                <div
                  key={p.id}
                  className="group rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] p-4 flex flex-col gap-3 hover:border-indigo-400/60 hover:shadow-md transition"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">{p.name}</h3>
                        {p.id === 'fleetmate' && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-300">
                            <Lock className="w-3 h-3" /> {T('builtIn')}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-semibold">
                        <span className="rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 px-2 py-0.5">
                          {p.loginType === 'email' ? T('loginEmail') : T('loginOtp')}
                        </span>
                        <span className="rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 px-2 py-0.5">
                          {T(TOKEN_KEY[p.tokenHandling] || 'tokBearer')}
                        </span>
                        <span className="rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 px-2 py-0.5">
                          {T('endpointsN', { count: endpointCount(p) })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-slate-50 dark:bg-black/20 divide-y divide-slate-200/70 dark:divide-white/5">
                    {ENVIRONMENTS.map((env) => {
                      const url = p.environments && p.environments[env.id] && p.environments[env.id].baseUrl;
                      return (
                        <div key={env.id} className="flex items-center gap-2 px-3 py-1.5 text-[11px]">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${url ? env.dot : 'bg-slate-300 dark:bg-slate-600'}`} />
                          <span className="w-16 shrink-0 font-semibold text-slate-600 dark:text-slate-300">{env.label}</span>
                          <span className={`truncate font-mono ${url ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400'}`} title={url || T('noUrlSaved')}>
                            {url ? url.replace(/^https?:\/\//, '') : T('notSet')}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{T('envsSet', { n: urlCount })}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" /> {T('edit')}
                      </button>
                      <button
                        type="button"
                        disabled={p.id === 'fleetmate'}
                        onClick={() => remove(p)}
                        title={p.id === 'fleetmate' ? T('builtInNoDelete') : T('deleteProject')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-400/30 text-red-600 dark:text-red-300 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {T('delete')}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {form && (
        <div className="glass-card rounded-2xl p-5 md:p-6 space-y-5">
          <div className="rounded-2xl bg-gradient-to-br from-blue-700 via-blue-800 to-slate-900 text-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-100/80 hover:text-white mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> {T('back')}
              </button>
              <h2 className="text-xl font-bold">{form.id ? T('editProject', { name: form.name }) : T('createProject')}</h2>
              <p className="text-xs text-blue-100/80 mt-1">{T('fillFour')}</p>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
              <span className="rounded-full bg-white/15 px-3 py-1">{T('envsOf', { n: filledEnvCount })}</span>
              <span className="rounded-full bg-white/15 px-3 py-1">{T('endpointsN', { count: parsedEndpointCount })}</span>
            </div>
          </div>

          <Section number={1} done={Boolean(form.name.trim() && form.loginType && form.tokenHandling)} icon={KeyRound} title={T('basics')} subtitle={T('basicsSub')}>
            <div className="space-y-4">
              <div className="max-w-md">
                <label className={labelCls}>{T('projectName')}<InfoTip id="prj_name" /></label>
                {form.id ? (
                  <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                ) : (
                  <>
                    <select
                      className={inputCls}
                      value={PROJECT_NAMES.includes(form.name) ? form.name : form.name || customName ? OTHER : ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        setCustomName(v === OTHER);
                        // Picking a known project fills its demo environment URLs (still editable).
                        const known = v !== OTHER && projectEnvironments[v] ? { ...projectEnvironments[v] } : {};
                        setCustomEnv({});
                        setForm({ ...form, name: v === OTHER ? '' : v, environments: known });
                      }}
                    >
                      <option value="">{T('selectProject')}</option>
                      {PROJECT_NAMES.map((n) => {
                        const taken = profiles.some((p) => p.name.toLowerCase() === n.toLowerCase());
                        return (
                          <option key={n} value={n} disabled={taken}>
                            {n}
                            {taken ? T('alreadyCreated') : ''}
                          </option>
                        );
                      })}
                      <option value={OTHER}>{T('otherName')}</option>
                    </select>
                    {(customName || (form.name && !PROJECT_NAMES.includes(form.name))) && (
                      <input
                        className={`${inputCls} mt-2`}
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder={T('projectName')}
                      />
                    )}
                  </>
                )}
              </div>
              <div>
                <label className={labelCls}>{T('loginType')}<InfoTip id="prj_loginType" /></label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {LOGIN_TYPES.map((opt) => {
                    const active = form.loginType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setForm({ ...form, loginType: opt.id })}
                        className={`text-left rounded-xl border px-4 py-3 transition cursor-pointer ${
                          active
                            ? 'border-indigo-500 bg-indigo-600/10 ring-2 ring-indigo-500/40'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:border-indigo-400/60'
                        }`}
                      >
                        <div className={`text-sm font-bold ${active ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-100'}`}>
                          {T(opt.labelKey)}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{T(opt.hintKey)}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className={labelCls}>{T('tokenHandling')}<InfoTip id="prj_tokenHandling" /></label>
                <ChoiceCards options={TOKEN_TYPES} value={form.tokenHandling} onChange={(v) => setForm({ ...form, tokenHandling: v })} />
              </div>
            </div>
          </Section>

          <Section
            number={2}
            done={filledEnvCount > 0}
            icon={Globe}
            title={T('envUrls')}
            subtitle={T('envUrlsSub')}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {ENVIRONMENTS.map((env) => {
                const value = form.environments[env.id] || '';
                return (
                  <div key={env.id} className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.03] overflow-hidden">
                    <div className={`h-1 ${env.dot}`} />
                    <div className="p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${env.dot}`} />
                        <span className="text-sm font-bold text-slate-800 dark:text-slate-100">{env.label}</span>
                        <InfoTip id="prj_envUrl" className="!ml-0" />
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          value.trim()
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-400 dark:bg-white/5'
                        }`}
                      >
                        {value.trim() ? T('configured') : T('notSet')}
                      </span>
                    </div>
                    {(() => {
                      // Every URL already known for this environment: this project's demo URL first, then the saved
                      // projects, then the demo list. Each one shows which project it belongs to.
                      const known = (projectEnvironments[form.name] || {})[env.id];
                      const choices = new Map();
                      const addChoice = (url, owner) => {
                        if (url && !choices.has(url)) choices.set(url, owner);
                      };
                      addChoice(known, form.name);
                      profiles.forEach((p) => addChoice(p.environments && p.environments[env.id] && p.environments[env.id].baseUrl, p.name));
                      Object.entries(projectEnvironments).forEach(([name, urls]) => addChoice(urls && urls[env.id], name));
                      addChoice(value, '');
                      const options = [...choices.entries()].map(([url, owner]) => ({ url, owner }));
                      const typing = customEnv[env.id];
                      return (
                        <>
                          <select
                            className={monoCls}
                            value={typing ? OTHER : value}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === OTHER) {
                                setCustomEnv((c) => ({ ...c, [env.id]: true }));
                              } else {
                                setCustomEnv((c) => ({ ...c, [env.id]: false }));
                                setEnv(env.id, v);
                              }
                            }}
                          >
                            <option value="">{T('notSetOpt')}</option>
                            {options.map(({ url, owner }) => (
                              <option key={url} value={url}>
                                {owner ? `${url}  (${owner})` : url}
                              </option>
                            ))}
                            <option value={OTHER}>{T('typeUrl')}</option>
                          </select>
                          {typing && (
                            <input
                              className={`${monoCls} mt-2`}
                              value={value}
                              onChange={(e) => setEnv(env.id, e.target.value)}
                              placeholder={`https://${env.id}.example.com`}
                            />
                          )}
                        </>
                      );
                    })()}
                    {validateEnvUrl(value) ? (
                      <p className="mt-1.5 text-[11px] font-semibold text-red-600">{validateEnvUrl(value)}</p>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">{T(ENV_HINT[env.id])}</p>
                    )}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              {T('urlNote')}
            </p>
          </Section>

          <Section
            number={3}
            done={PATH_FIELDS.some((f) => (form.paths[f.key] || '').trim())}
            icon={Route}
            title={T('pathsTitle')}
            subtitle={T('pathsSub')}
          >
            {!form.loginType && (
              <p className="mb-3 text-xs text-amber-600">
                {T('chooseLoginFirst')}
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {PATH_FIELDS.filter((f) => !form.loginType || f.loginType === 'both' || f.loginType === form.loginType).map((f) => (
                <div key={f.key}>
                  <label className={labelCls}>{pathLabel(f)}<InfoTip id={`prj_path_${f.key}`} /></label>
                  <input
                    className={monoCls}
                    value={form.paths[f.key] || ''}
                    onChange={(e) => setPathValue(f.key, e.target.value)}
                    placeholder={f.placeholder}
                  />
                  {validatePathValue(form.paths[f.key], t) && (
                    <p className="mt-1 text-[11px] font-semibold text-red-600">{validatePathValue(form.paths[f.key], t)}</p>
                  )}
                </div>
              ))}
            </div>
            <details className="mt-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/5 p-3">
              <summary className="cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200">
                {T('bodyAdv')}
              </summary>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {T('bodyHelp1')}{' '}
                {T('bodyUse')} {'{{csv.mobile}}'}, {'{{csv.otp}}'}, {'{{csv.email}}'}, {'{{csv.password}}'} {T('bodyUseFor')} {'{{name}}'} {T('bodyUseEnd')}
              </p>
              <div className="mt-3 space-y-4">
                {BODY_STEPS.filter((x) => !form.loginType || x.loginType === 'both' || x.loginType === form.loginType).map((st) => (
                  <div key={st.key}>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1.5">{bodyLabel(st)}</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className={labelCls}>{T('reqBody')}<InfoTip id="prj_bodyPayload" /></label>
                        <textarea
                          rows={5}
                          className={monoCls}
                          value={((form.bodies || {})[st.key] || {}).payload || ''}
                          onChange={(e) => setBody(st.key, 'payload', e.target.value)}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>{T('extractVals')}<InfoTip id="prj_bodyExtract" /></label>
                        <textarea
                          rows={5}
                          className={monoCls}
                          value={((form.bodies || {})[st.key] || {}).extract || ''}
                          onChange={(e) => setBody(st.key, 'extract', e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </Section>

          <Section
            number={4}
            done={parsedEndpointCount > 0}
            icon={ListTree}
            title={T('endpointsTitle')}
            subtitle={T('endpointsSub')}
          >
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-white/5 p-1 mb-4 text-xs font-bold">
              {[
                { id: 'type', label: T('modeType') },
                { id: 'file', label: T('modeFile') },
                { id: 'url', label: T('modeUrl') },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setEpMode(tab.id);
                    setImportMsg(null);
                  }}
                  className={`px-4 py-2 rounded-lg transition cursor-pointer ${
                    epMode === tab.id
                      ? 'bg-white dark:bg-indigo-600 text-indigo-700 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-3">
                {epMode === 'type' && (
                  <>
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {T('onePerLine')}
                        <InfoTip id="prj_endpointsText" />
                      </label>
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, endpointsText: f.endpointsText ? f.endpointsText : EXAMPLE_ENDPOINTS }))}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer"
                      >
                        {T('insertExample')}
                      </button>
                    </div>
                    <textarea
                      className={`${monoCls} h-64 leading-relaxed`}
                      value={form.endpointsText}
                      onChange={(e) => setForm({ ...form, endpointsText: e.target.value })}
                      placeholder={EXAMPLE_ENDPOINTS}
                      spellCheck={false}
                    />
                    {(() => {
                      const problems = checkEndpointLines(form.endpointsText, t);
                      if (!problems.length) return null;
                      return (
                        <div className="rounded-lg bg-red-50 dark:bg-red-500/10 px-3 py-2 text-[11px] text-red-700 dark:text-red-300 space-y-1">
                          <div className="font-bold">
                            {T('linesBad', { count: problems.length })}
                          </div>
                          {problems.slice(0, 5).map((p) => (
                            <div key={p.line}>
                              {T('lineMsg', { line: p.line, msg: p.msg })} <span className="font-mono opacity-70">({p.text.slice(0, 50)})</span>
                            </div>
                          ))}
                          {problems.length > 5 && <div>{T('andMore', { n: problems.length - 5 })}</div>}
                        </div>
                      );
                    })()}
                  </>
                )}

                {epMode === 'file' && (
                  <label className="flex flex-col items-center justify-center gap-2 h-64 rounded-xl border-2 border-dashed border-slate-300 dark:border-white/15 hover:border-indigo-400 bg-slate-50/60 dark:bg-white/[0.02] text-center cursor-pointer px-4">
                    <Upload className="w-7 h-7 text-indigo-500" />
                    <span className="text-sm font-bold text-slate-700 dark:text-slate-100">{T('chooseFile')}<InfoTip id="prj_importFile" /></span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {T('fileTypes')}
                    </span>
                    <input type="file" accept=".json,.csv,text/csv,application/json" className="hidden" onChange={importFromFile} />
                  </label>
                )}

                {epMode === 'url' && (
                  <div className="h-64 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] p-4 space-y-3">
                    <div className="text-sm font-bold text-slate-700 dark:text-slate-100">{T('swaggerLink')}<InfoTip id="prj_importUrl" /></div>
                    <input
                      className={monoCls}
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                      placeholder="https://dev.example.com/api-json"
                    />
                    <button
                      type="button"
                      disabled={importing || !importUrl.trim()}
                      onClick={importFromUrl}
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {importing ? T('fetching') : T('fetchApis')}
                    </button>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {T('fetchNote')}
                    </p>
                  </div>
                )}

                {importMsg && (
                  <div
                    className={`rounded-lg px-3 py-2 text-[11px] font-semibold ${
                      importMsg.ok
                        ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {importMsg.text}
                  </div>
                )}

                <details className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <summary className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                    <Info className="w-4 h-4 text-indigo-500" /> {T('howTo')}
                  </summary>
                  <div className="mt-2 space-y-1.5">
                    <p>
                      {T('howFormat')}
                    </p>
                    <p>
                      {T('howPath')}
                    </p>
                    <p className="font-semibold">{T('howSafe')}</p>
                    {form.id === 'fleetmate' && <p>{T('howFleet')}</p>}
                  </div>
                </details>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] flex flex-col min-h-[16rem]">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-200 dark:border-white/10">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{T('preview')}</span>
                  <span className="rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 px-2.5 py-0.5 text-[11px] font-bold">
                    {T('apisN', { n: parsedEndpointCount })}
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto max-h-80 divide-y divide-slate-200/70 dark:divide-white/5">
                  {parseEndpoints(form.endpointsText)
                    .slice(0, 200)
                    .map((e, i) => (
                      <div key={`${e.method}-${e.path}-${i}`} className="flex items-center gap-2 px-4 py-1.5 text-[11px]">
                        <span
                          className={`w-14 shrink-0 text-center rounded px-1.5 py-0.5 font-bold ${
                            {
                              GET: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
                              POST: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
                              PUT: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
                              PATCH: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
                              DELETE: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
                            }[e.method] || 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {e.method}
                        </span>
                        <span className="font-mono truncate text-slate-700 dark:text-slate-200" title={e.path}>
                          {e.path}
                        </span>
                        {e.module && <span className="ml-auto shrink-0 text-slate-400">{e.module}</span>}
                      </div>
                    ))}
                  {parsedEndpointCount === 0 && (
                    <div className="flex h-full min-h-[10rem] items-center justify-center px-6 text-center text-xs text-slate-400">
                      {T('apisShownHere')}
                    </div>
                  )}
                  {parsedEndpointCount > 200 && (
                    <div className="px-4 py-2 text-[11px] text-slate-400">{T('firstOf', { n: parsedEndpointCount })}</div>
                  )}
                </div>
              </div>
            </div>
          </Section>

          <div className="sticky bottom-0 -mx-5 md:-mx-6 -mb-5 md:-mb-6 px-5 md:px-6 py-3 space-y-2 rounded-b-2xl border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0d1a3a]/95 backdrop-blur">
          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 text-xs font-semibold px-4 py-2.5">{error}</div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {T('prodNote')}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold cursor-pointer"
              >
                {T('cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={save}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-sm shadow-indigo-500/20 disabled:opacity-50 cursor-pointer"
              >
                {saving ? T('saving') : T('saveProject')}
              </button>
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
