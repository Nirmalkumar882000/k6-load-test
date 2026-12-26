import test from 'node:test';
import assert from 'node:assert/strict';

import { validateConnectionConfig, ALLOWED_TYPES } from '../validators/connection.validator.js';
import { encryptSecret, decryptSecret, maskConnection } from '../services/crypto.service.js';
import { generateSyntheticRecords, toCsvString } from '../services/seed.service.js';
import { testDirectOrSavedConnection } from '../services/connection.service.js';

test('validateConnectionConfig supports all 4 database engines and rejects invalid types', () => {
  assert.ok(ALLOWED_TYPES instanceof Set);
  assert.deepEqual(Array.from(ALLOWED_TYPES).sort(), ['mariadb', 'mongodb', 'mysql', 'postgres']);

  const pg = validateConnectionConfig({
    type: 'postgres',
    host: 'localhost',
    port: '5432',
    database: 'kanchi_school',
    username: 'postgres_monitor',
    password: 'secret',
  });
  assert.equal(pg.type, 'postgres');
  assert.equal(pg.port, 5432);

  const mongoUri = validateConnectionConfig({
    type: 'mongodb',
    uri: 'mongodb://localhost:27017/kanchi_k6_test',
  });
  assert.equal(mongoUri.type, 'mongodb');
  assert.equal(mongoUri.database, 'kanchi_k6_test');

  assert.throws(() => validateConnectionConfig({ type: 'oracle', host: 'localhost' }), /Unsupported database type/);
});

test('AES-256-GCM encryption roundtrip and connection masking never expose secrets', () => {
  const secret = 'SuperSecretDBPass!2026';
  const encrypted = encryptSecret(secret);
  assert.ok(encrypted.includes(':'));
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);

  const masked = maskConnection({
    id: 'conn_1',
    name: 'UAT PG',
    type: 'postgres',
    host: 'localhost',
    port: 5432,
    database: 'kanchi_school',
    username: 'postgres_monitor',
    passwordEnc: encrypted,
    uriEnc: encryptSecret('mongodb://user:pass@host/db'),
  });

  assert.equal(masked.hasPassword, true);
  assert.equal(masked.hasUri, true);
  assert.equal('password' in masked, false);
  assert.equal('passwordEnc' in masked, false);
  assert.equal('uri' in masked, false);
  assert.equal('uriEnc' in masked, false);
});

test('generateSyntheticRecords and toCsvString produce deterministic schema with testRunId', () => {
  const { testRunId, count, rows } = generateSyntheticRecords(25, 'run_unit_01');
  assert.equal(testRunId, 'run_unit_01');
  assert.equal(count, 25);
  assert.equal(rows.length, 25);
  assert.equal(rows[0].testRunId, 'run_unit_01');
  assert.ok(rows[0].username.startsWith('perf_user_'));
  assert.ok(rows[0].email.endsWith('@kanchi-k6.test'));

  const csv = toCsvString(rows);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 26);
  assert.ok(lines[0].includes('test_run_id'));
});

test('Real database adapters fail cleanly without mocking when target port is unreachable', async () => {
  const closedPort = 59991;
  for (const type of ['postgres', 'mariadb', 'mysql', 'mongodb']) {
    const res = await testDirectOrSavedConnection({
      type,
      host: '127.0.0.1',
      port: closedPort,
      database: 'kanchi_k6_test',
      username: 'nobody',
      password: 'wrong',
      connectTimeoutMs: 1000,
    });
    assert.equal(res.connected, false, `${type} should report connected: false on closed port`);
    assert.equal(res.type, type);
    assert.ok(typeof res.error === 'string' && res.error.length > 0);
  }
});
