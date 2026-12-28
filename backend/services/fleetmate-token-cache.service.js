'use strict';

/**
 * Cache of Fleet Mate sessions, one row per synthetic user, kept in
 * load-testing/data/tokens.json.
 *
 * Refresh tokens are single-use: presenting a rotated one revokes the whole
 * family. So each mobile number owns exactly one row, and rows are only
 * ever replaced by the row's own user. Writes are atomic (temp file + rename)
 * so a crash cannot leave a half-written file.
 */

const fs = require('fs');
const path = require('path');

const TOKEN_FILE = path.resolve(__dirname, '..', '..', 'load-testing', 'data', 'tokens.json');
const TMP_FILE = `${TOKEN_FILE}.tmp`;
// Treat a token as expired this long before its real expiry, so a run never starts with a token about to die.
const EXPIRY_SKEW_MS = 60 * 1000;

function readAll() {
  if (!fs.existsSync(TOKEN_FILE)) return { version: 1, users: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
    return { version: 1, users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {} };
  } catch {
    // A corrupt cache must not block a run; it is rebuilt through OTP login.
    return { version: 1, users: {} };
  }
}

function writeAll(data) {
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TMP_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(TMP_FILE, TOKEN_FILE);
}

function getEntry(mobile) {
  return readAll().users[mobile] || null;
}

function setEntry(mobile, entry) {
  const data = readAll();
  data.users[mobile] = { ...entry, updatedAt: new Date().toISOString() };
  writeAll(data);
  return data.users[mobile];
}

function isAccessValid(entry, now = Date.now()) {
  if (!entry || !entry.accessToken || !entry.accessExpiresAt) return false;
  return Date.parse(entry.accessExpiresAt) - EXPIRY_SKEW_MS > now;
}

/** Summary without secrets, for the UI and for logs. */
function getStatus() {
  const { users } = readAll();
  const now = Date.now();
  const rows = Object.entries(users).map(([mobile, e]) => ({
    mobile,
    accessValid: isAccessValid(e, now),
    accessExpiresAt: e.accessExpiresAt || null,
    refreshIssuedAt: e.refreshIssuedAt || null,
    updatedAt: e.updatedAt || null,
  }));
  return {
    file: path.relative(path.resolve(__dirname, '..', '..'), TOKEN_FILE),
    total: rows.length,
    accessValid: rows.filter((r) => r.accessValid).length,
    rows,
  };
}

module.exports = { TOKEN_FILE, getEntry, setEntry, isAccessValid, getStatus, EXPIRY_SKEW_MS };
