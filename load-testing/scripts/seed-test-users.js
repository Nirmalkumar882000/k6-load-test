#!/usr/bin/env node
/**
 * Synthetic Test User Seed Generator & Optional PostgreSQL Seeder
 * Reads data/users.csv and generates:
 *   1) database/seed-test-users.sql (idempotent INSERT ... ON CONFLICT DO NOTHING)
 *   2) database/cleanup-test-users.sql (removes ONLY synthetic perf_user_% / 900000% rows)
 *
 * Usage:
 *   npm run data:seed                   # Generates SQL files
 *   node scripts/seed-test-users.js --apply   # Also executes against PostgreSQL via psql/Docker
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const CSV_PATH = path.join(ROOT_DIR, 'data', 'users.csv');
const SEED_SQL_PATH = path.join(ROOT_DIR, 'database', 'seed-test-users.sql');
const CLEANUP_SQL_PATH = path.join(ROOT_DIR, 'database', 'cleanup-test-users.sql');

const applyFlag = process.argv.includes('--apply');

if (!fs.existsSync(CSV_PATH)) {
  console.error('Missing data/users.csv. Run: npm run data:generate');
  process.exit(1);
}

const lines = fs.readFileSync(CSV_PATH, 'utf8').trim().split(/\r?\n/);
const headers = lines[0].split(',').map((h) => h.trim());
const users = [];
for (let i = 1; i < lines.length; i++) {
  if (!lines[i].trim()) continue;
  const vals = lines[i].split(',').map((v) => v.trim());
  const obj = {};
  headers.forEach((h, idx) => (obj[h] = vals[idx] || ''));
  users.push(obj);
}

// Note: Adjust table/column names in this SQL to match your NestJS TypeORM User entity if needed.
const seedLines = [
  '-- ============================================================================',
  `-- Synthetic Load-Test User Seed (${users.length} dedicated test accounts)`,
  '-- Safe & idempotent: uses ON CONFLICT DO NOTHING; never modifies real users.',
  '-- ============================================================================',
  'BEGIN;',
  '',
];

for (const u of users) {
  // Deterministic SHA-256 placeholder hash; replace with bcrypt in app seeder if required
  const pwdHash = crypto.createHash('sha256').update(u.password).digest('hex');
  const email = u.email.replace(/'/g, "''");
  const mobile = u.mobile.replace(/'/g, "''");
  const role = (u.role || 'student').replace(/'/g, "''");
  seedLines.push(
    `INSERT INTO users (email, mobile, password_hash, role, is_active) VALUES ('${email}', '${mobile}', '${pwdHash}', '${role}', true) ON CONFLICT (email) DO NOTHING;`
  );
}

seedLines.push('', 'COMMIT;', '');
fs.writeFileSync(SEED_SQL_PATH, seedLines.join('\n'), 'utf8');

const cleanupSql = [
  '-- ============================================================================',
  '-- Cleanup ONLY synthetic performance-testing accounts',
  '-- ============================================================================',
  'BEGIN;',
  "DELETE FROM users WHERE email LIKE 'perf_user_%@kanchischool.test' OR mobile LIKE '900000%';",
  'COMMIT;',
  '',
].join('\n');
fs.writeFileSync(CLEANUP_SQL_PATH, cleanupSql, 'utf8');

console.log(`[OK] Generated seed SQL (${users.length} users): ${SEED_SQL_PATH}`);
console.log(`[OK] Generated cleanup SQL: ${CLEANUP_SQL_PATH}`);

if (applyFlag) {
  const host = process.env.PGHOST || 'localhost';
  const port = String(process.env.PGPORT || 5432);
  const db = process.env.PGDATABASE || 'kanchi_school';
  const user = process.env.PGUSER || 'postgres';
  const container = process.env.DOCKER_DB_CONTAINER || 'kanchi-postgres';

  try {
    execFileSync('psql', ['-h', host, '-p', port, '-U', user, '-d', db, '-f', SEED_SQL_PATH], {
      stdio: 'inherit',
    });
    console.log('[OK] Seed SQL applied via local psql.');
  } catch (_) {
    try {
      const sqlContent = fs.readFileSync(SEED_SQL_PATH, 'utf8');
      execFileSync('docker', ['exec', '-i', container, 'psql', '-U', user, '-d', db], {
        input: sqlContent,
        stdio: ['pipe', 'inherit', 'inherit'],
      });
      console.log(`[OK] Seed SQL applied via Docker container (${container}).`);
    } catch (err) {
      console.error(`[ERROR] Could not apply seed SQL via psql or Docker (${container}): ${err.message}`);
      process.exit(1);
    }
  }
}
