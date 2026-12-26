#!/usr/bin/env node
/**
 * Generates example request bodies for the FleetMate API from its own zod schemas.
 *
 * Usage:
 *   node load-testing/scripts/generate-fleetmate-examples.js "D:/git/skanda-fleet-mate"
 *
 * How it works (nothing is installed in the FleetMate repo):
 *   1. Each packages/validation/src/*.schema.ts file is bundled with esbuild (zod kept external)
 *      and loaded, so every exported zod schema is available by name.
 *   2. Each backend *.nest.controller.ts is scanned for its base path, its route decorators and
 *      the `@Body(new ZodPipe(Schema))` used by each handler.
 *   3. The schema is turned into an example JSON object and written to
 *      frontend/src/data/fleetmate-examples.json, keyed by "METHOD /api/v1/path".
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT_FILE = path.join(ROOT, 'frontend', 'src', 'data', 'fleetmate-examples.json');
const API_PREFIX = 'api/v1';

const repo = path.resolve(process.argv[2] || process.env.FLEETMATE_REPO || '');
if (!repo || !fs.existsSync(path.join(repo, 'apps', 'backend', 'src'))) {
  console.error('Pass the FleetMate repo path, e.g. node load-testing/scripts/generate-fleetmate-examples.js "D:/git/skanda-fleet-mate"');
  process.exit(1);
}

// ---------- 1. Load zod schemas from the validation package ----------

const validationSrc = path.join(repo, 'packages', 'validation', 'src');
// Built inside node_modules so that `require('zod')` resolves to this project's zod.
const tmpDir = fs.mkdtempSync(path.join(ROOT, 'node_modules', '.fleetmate-schemas-'));
const esbuild = require('esbuild');

const schemaExports = new Map(); // exportName -> zod schema
const schemaFiles = fs
  .readdirSync(validationSrc)
  .filter((f) => /\.schema\.ts$/.test(f) && !/\.test\.ts$/.test(f));

for (const file of schemaFiles) {
  const outFile = path.join(tmpDir, file.replace(/\.ts$/, '.cjs'));
  esbuild.buildSync({
    entryPoints: [path.join(validationSrc, file)],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: outFile,
    external: ['zod'],
    logLevel: 'silent',
  });
  // Resolve 'zod' from this project so both sides share one zod copy.
  const mod = require(outFile);
  for (const [name, value] of Object.entries(mod)) {
    if (value && value._def && value._def.typeName) schemaExports.set(name, value);
  }
}

// ---------- 2. Scan controllers for routes and body schemas ----------

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (entry.name.endsWith('.nest.controller.ts')) acc.push(full);
  }
  return acc;
}

function controllerBase(text) {
  const m = text.match(/@Controller\(([\s\S]*?)\)\s*(?:\n|@)/);
  if (!m) return null;
  const arg = m[1];
  const at = arg.match(/at\(\s*['"`]([^'"`]+)['"`]\s*\)/);
  if (at) return at[1];
  const tpl = arg.match(/\/([^/'"`]+)['"`]\s*\)?\.replace/);
  if (tpl) return tpl[1];
  const lit = arg.match(/['"`]([^'"`]+)['"`]/);
  return lit ? lit[1].replace(/^\//, '') : null;
}

const routes = []; // { method, path, bodySchema }
for (const file of walk(path.join(repo, 'apps', 'backend', 'src'))) {
  // A file can hold several controllers, so each @Controller block is scanned with its own base path.
  const chunks = fs.readFileSync(file, 'utf8').split(/(?=@Controller\()/).slice(1);
  for (const text of chunks) {
    const base = controllerBase(text);
    if (base === null) continue;

    const decorators = [...text.matchAll(/@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)'|`([^`]*)`)?\s*\)/g)];
    decorators.forEach((d, i) => {
      const start = d.index;
      const end = i + 1 < decorators.length ? decorators[i + 1].index : text.length;
      const segment = text.slice(start, end);
      const body = segment.match(/@Body\(\s*new ZodPipe\((\w+)\)/) || segment.match(/parse\(\s*(\w+)\s*,\s*req\.body/);
      const sub = d[2] ?? d[3] ?? '';
      const fullPath = [API_PREFIX, base, sub].filter(Boolean).join('/').replace(/\/+/g, '/');
      routes.push({
        method: d[1].toUpperCase(),
        path: '/' + fullPath,
        bodySchema: body ? body[1] : null,
      });
    });
  }
}

// ---------- 3. Turn a zod schema into an example value ----------

const FIELD_HINTS = [
  [/email/i, 'user@example.com'],
  [/password/i, 'ChangeMe_Example_2026!'],
  [/otp/i, '123456'],
  [/phone|mobile/i, '9876543210'],
  [/uuid|id$/i, '00000000-0000-4000-8000-000000000000'],
  [/url|link/i, 'https://example.com'],
  [/date|effective|from|until|since/i, '2026-01-01'],
  [/time/i, '08:00'],
];

function exampleFor(schema, fieldName = '', depth = 0) {
  if (!schema || depth > 8) return null;
  const def = schema._def;
  switch (def.typeName) {
    case 'ZodObject': {
      const shape = schema.shape || def.shape();
      const out = {};
      for (const [key, child] of Object.entries(shape)) out[key] = exampleFor(child, key, depth + 1);
      return out;
    }
    case 'ZodOptional':
    case 'ZodNullable':
    case 'ZodBranded':
    case 'ZodReadonly':
      return exampleFor(def.innerType || def.type, fieldName, depth + 1);
    case 'ZodDefault':
      return def.defaultValue();
    case 'ZodEffects':
      return exampleFor(def.schema, fieldName, depth + 1);
    case 'ZodPipeline':
      return exampleFor(def.in, fieldName, depth + 1);
    case 'ZodLazy':
      return exampleFor(def.getter(), fieldName, depth + 1);
    case 'ZodString': {
      const hint = FIELD_HINTS.find(([re]) => re.test(fieldName));
      return hint ? hint[1] : 'example';
    }
    case 'ZodNumber':
      return def.checks?.find((c) => c.kind === 'min')?.value ?? 1;
    case 'ZodBigInt':
      return 1;
    case 'ZodBoolean':
      return false;
    case 'ZodDate':
      return '2026-01-01T00:00:00.000Z';
    case 'ZodLiteral':
      return def.value;
    case 'ZodEnum':
      return def.values[0];
    case 'ZodNativeEnum':
      return Object.values(def.values)[0];
    case 'ZodArray':
      return [exampleFor(def.type, fieldName, depth + 1)];
    case 'ZodTuple':
      return def.items.map((item) => exampleFor(item, fieldName, depth + 1));
    case 'ZodRecord':
      return {};
    case 'ZodUnion':
    case 'ZodDiscriminatedUnion':
      return exampleFor(def.options[0], fieldName, depth + 1);
    case 'ZodIntersection':
      return { ...(exampleFor(def.left, fieldName, depth + 1) || {}), ...(exampleFor(def.right, fieldName, depth + 1) || {}) };
    default:
      return null;
  }
}

// ---------- 4. Write the examples file ----------

// Path parameter names differ between code and the CSV (:id vs :studentId), so all params are normalised.
function routeKey(method, p) {
  return `${method} ${p.replace(/:[A-Za-z_]\w*/g, ":p")}`;
}


const examples = {};
let missingSchema = 0;
for (const route of routes) {
  if (!route.bodySchema) continue;
  const schema = schemaExports.get(route.bodySchema);
  if (!schema) {
    missingSchema++;
    continue;
  }
  const key = routeKey(route.method, route.path);
  examples[key] = { payload: exampleFor(schema) };
}

// Routes with no body still get an entry so the UI can show "no body needed".
for (const route of routes) {
  const key = routeKey(route.method, route.path);
  if (!examples[key] && (route.method === 'POST' || route.method === 'PUT' || route.method === 'PATCH')) {
    examples[key] = { payload: null };
  }
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(examples, null, 2) + '\n');

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log(`Routes scanned: ${routes.length}`);
console.log(`Schemas loaded: ${schemaExports.size}`);
console.log(`Examples written: ${Object.keys(examples).length} -> ${path.relative(ROOT, OUT_FILE)}`);
if (missingSchema) console.log(`Body schemas not found: ${missingSchema}`);
