// Turns an OpenAPI / Swagger JSON, a Postman collection or a CSV into endpoint rows:
//   { method, path, module }
// Only paths are kept. The base URL always comes from the environment chosen in the runner.

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function cleanPath(p) {
  let out = String(p || '').trim();
  out = out.replace(/^https?:\/\/[^/]+/i, ''); // drop an origin
  out = out.replace(/^\{\{[^}]+\}\}/, ''); // drop a {{baseUrl}} style variable prefix
  out = out.split('?')[0].split('#')[0];
  out = out.replace(/\{([A-Za-z0-9_]+)\}/g, ':$1'); // {id} -> :id
  if (!out.startsWith('/')) out = `/${out}`;
  return out.replace(/\/{2,}/g, '/');
}

function guessModule(path) {
  const parts = path.split('/').filter(Boolean);
  const idx = parts.findIndex((s) => !/^(api|v\d+)$/i.test(s));
  const seg = idx >= 0 ? parts[idx] : '';
  return seg && !seg.startsWith(':') ? seg : 'general';
}

function parseOpenApi(spec) {
  const rows = [];
  let prefix = '';
  if (spec.swagger && spec.basePath && spec.basePath !== '/') prefix = spec.basePath; // Swagger 2
  if (spec.openapi && Array.isArray(spec.servers) && spec.servers[0] && spec.servers[0].url) {
    try {
      const u = new URL(spec.servers[0].url, 'http://placeholder');
      if (u.pathname && u.pathname !== '/') prefix = u.pathname.replace(/\/+$/, '');
    } catch {
      /* ignore a server url that cannot be parsed */
    }
  }
  for (const [rawPath, item] of Object.entries(spec.paths || {})) {
    for (const m of METHODS) {
      const op = item && item[m];
      if (!op) continue;
      const path = cleanPath(prefix + rawPath);
      const tag = Array.isArray(op.tags) && op.tags[0] ? String(op.tags[0]) : '';
      rows.push({ method: m.toUpperCase(), path, module: tag || guessModule(path) });
    }
  }
  return rows;
}

function parsePostman(collection) {
  const rows = [];
  const walk = (items, folder) => {
    for (const it of items || []) {
      if (Array.isArray(it.item)) {
        walk(it.item, it.name || folder);
      } else if (it.request) {
        const req = it.request;
        const method = String(req.method || 'GET').toUpperCase();
        let raw = '';
        if (typeof req.url === 'string') raw = req.url;
        else if (req.url && Array.isArray(req.url.path)) raw = `/${req.url.path.join('/')}`;
        else if (req.url && req.url.raw) raw = req.url.raw;
        if (!raw) continue;
        const path = cleanPath(raw);
        rows.push({ method, path, module: folder || guessModule(path) });
      }
    }
  };
  walk(collection.item, '');
  return rows;
}

// A small CSV reader that handles quoted values.
function parseCsvLines(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

function parseCsv(text) {
  const lines = parseCsvLines(text);
  if (!lines.length) return [];
  const header = lines[0].map((h) => h.trim().toLowerCase());
  const col = (names) => header.findIndex((h) => names.includes(h));
  const hasHeader = col(['url', 'path', 'endpoint']) >= 0;
  let iMethod = 0;
  let iPath = 1;
  let iModule = 2;
  let body = lines;
  if (hasHeader) {
    iMethod = col(['method', 'verb']);
    iPath = col(['url', 'path', 'endpoint']);
    iModule = col(['module', 'tag', 'group', 'folder']);
    body = lines.slice(1);
  }
  const rows = [];
  for (const r of body) {
    const rawPath = (r[iPath] || '').trim();
    if (!rawPath) continue;
    const method = String(iMethod >= 0 ? r[iMethod] || 'GET' : 'GET').trim().toUpperCase();
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) continue;
    const path = cleanPath(rawPath);
    const mod = iModule >= 0 ? (r[iModule] || '').trim() : '';
    rows.push({ method, path, module: mod || guessModule(path) });
  }
  return rows;
}

/** Detects the format of `text` and returns { rows, format } or throws an Error with a readable message. */
export function importEndpoints(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('The file is empty');
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let json;
    try {
      json = JSON.parse(trimmed);
    } catch {
      throw new Error('This looks like JSON but it could not be read');
    }
    if (json && (json.openapi || json.swagger) && json.paths) return { rows: parseOpenApi(json), format: 'OpenAPI / Swagger' };
    if (json && Array.isArray(json.item)) return { rows: parsePostman(json), format: 'Postman collection' };
    throw new Error('Unknown JSON. Use an OpenAPI/Swagger file or a Postman collection');
  }
  if (/^<!doctype html|^<html|^<\?xml/i.test(trimmed)) {
    throw new Error(
      'This is a web page, not the API document. Open the Swagger page and copy the JSON link (often /api-json, /v3/api-docs or /swagger.json)',
    );
  }
  if (/^(openapi|swagger)\s*:/m.test(trimmed) && !trimmed.includes(',')) {
    throw new Error('This is a YAML file. Only JSON is supported, so convert it to JSON (Swagger Editor: File > Convert) or use the JSON link');
  }
  const rows = parseCsv(trimmed);
  if (rows.length) return { rows, format: 'CSV' };
  // Plain lines such as "GET /users" or "/users", the same format as the text box.
  const lineRows = trimmed
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => {
      const m = l.match(/^(GET|POST|PUT|PATCH|DELETE)\s+(\S+)/i);
      const target = (m ? m[2] : l.split(/\s+/)[0]).replace(/^https?:\/\/[^/]+/i, '').split('?')[0];
      return target.startsWith('/') ? { method: m ? m[1].toUpperCase() : 'GET', path: target, module: guessModule(target) } : null;
    })
    .filter(Boolean);
  return { rows: lineRows, format: 'Text lines' };
}

/** Rows -> the textarea format: METHOD /path | module */
export function rowsToLines(rows) {
  return rows.map((e) => `${e.method} ${e.path}${e.module && e.module !== 'general' ? ` | ${e.module}` : ''}`);
}
