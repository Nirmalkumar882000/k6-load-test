'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..', '..', 'load-testing');

function buildPgEnv(params = {}) {
  const env = Object.assign({}, process.env);
  if (params.host) env.PGHOST = params.host;
  if (params.port) env.PGPORT = String(params.port);
  if (params.database) env.PGDATABASE = params.database;
  if (params.user) env.PGUSER = params.user;
  if (params.password) env.PGPASSWORD = params.password;
  return env;
}

function testPostgresConnection(params) {
  const env = buildPgEnv(params);
  const out = execFileSync(process.execPath, [path.join(ROOT_DIR, 'database', 'postgres-monitor.js'), '--once'], {
    env,
    encoding: 'utf8',
  });
  return JSON.parse(out);
}

function seedSyntheticUsers(params) {
  const args = [path.join(ROOT_DIR, 'scripts', 'seed-test-users.js')];
  if (params.apply) args.push('--apply');
  const out = execFileSync(process.execPath, args, {
    env: buildPgEnv(params),
    encoding: 'utf8',
  });
  return { ok: true, output: out };
}

function cleanupSyntheticUsers(params) {
  const sqlPath = path.join(ROOT_DIR, 'database', 'cleanup-test-users.sql');
  if (!fs.existsSync(sqlPath)) {
    const err = new Error('cleanup-test-users.sql not found. Run Seed first.');
    err.statusCode = 404;
    throw err;
  }
  execFileSync(
    'psql',
    [
      '-h', params.host || process.env.PGHOST || 'localhost',
      '-p', String(params.port || process.env.PGPORT || 5432),
      '-U', params.user || process.env.PGUSER || 'postgres',
      '-d', params.database || process.env.PGDATABASE || 'kanchi_school',
      '-f', sqlPath,
    ],
    { env: buildPgEnv(params), encoding: 'utf8' }
  );
  return { ok: true, message: 'Synthetic test users cleaned up.' };
}

module.exports = {
  testPostgresConnection,
  seedSyntheticUsers,
  cleanupSyntheticUsers,
};
