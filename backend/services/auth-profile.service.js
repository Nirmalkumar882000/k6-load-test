'use strict';

/**
 * Lists project auth profiles from load-testing/config/auth-profiles/*.json.
 * Profiles hold public URLs and paths only; the UI reads them to fill a login flow.
 */

const fs = require('fs');
const path = require('path');

const PROFILE_DIR = path.resolve(__dirname, '..', '..', 'load-testing', 'config', 'auth-profiles');

function listProfiles() {
  if (!fs.existsSync(PROFILE_DIR)) return [];
  return fs
    .readdirSync(PROFILE_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(PROFILE_DIR, f), 'utf8'));
      } catch {
        return null;
      }
    })
    .filter((p) => p && p.id && p.name);
}

module.exports = { listProfiles, PROFILE_DIR };
