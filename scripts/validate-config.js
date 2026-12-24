#!/usr/bin/env node
/**
 * Pre-flight Configuration Validator
 * Validates test-config.json, thresholds.json, environments, API configs, and test data.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const errors = [];

function checkJsonFile(relPath, requiredKeys) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    errors.push(`Missing file: ${relPath}`);
    return null;
  }
  try {
    const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    for (const key of requiredKeys) {
      if (data[key] === undefined) {
        errors.push(`${relPath}: missing required key "${key}"`);
      }
    }
    return data;
  } catch (err) {
    errors.push(`${relPath}: invalid JSON (${err.message})`);
    return null;
  }
}

const testCfg = checkJsonFile('config/test-config.json', ['projectName', 'safety', 'scenarios']);
checkJsonFile('config/thresholds.json', ['api', 'database', 'infrastructure']);

if (testCfg && testCfg.safety && testCfg.safety.maxAllowedVUs > 5000) {
  errors.push('config/test-config.json: maxAllowedVUs exceeds safe ceiling');
}

for (const envName of ['local', 'uat', 'staging', 'custom', 'logistic']) {
  checkJsonFile(`config/environments/${envName}.json`, ['name', 'baseUrl', 'auth', 'database']);
}

const registry = checkJsonFile('config/apis/registry.json', ['apis']);
const validMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
if (registry) {
  const groups = [
    { dir: 'website', list: registry.website || [] },
    { dir: 'mobile', list: registry.mobile || [] },
  ];
  for (const g of groups) {
    for (const apiId of g.list) {
      const api = checkJsonFile(`config/apis/${g.dir}/${apiId}.json`, ['id', 'name', 'method', 'endpoint', 'expectedStatus']);
      if (api && !validMethods.has(String(api.method).toUpperCase())) {
        errors.push(`config/apis/${g.dir}/${apiId}.json: invalid HTTP method "${api.method}"`);
      }
    }
  }
}

const usersCsv = path.join(rootDir, 'data', 'users.csv');
if (!fs.existsSync(usersCsv)) {
  errors.push('Missing data/users.csv (run: npm run data:generate)');
} else {
  const lineCount = fs.readFileSync(usersCsv, 'utf8').trim().split(/\r?\n/).length - 1;
  if (lineCount < 1) {
    errors.push('data/users.csv has no user rows');
  } else {
    console.log(`[OK] data/users.csv contains ${lineCount} test accounts.`);
  }
}

if (errors.length > 0) {
  console.error('Configuration validation FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('[OK] All framework configurations validated successfully.');
