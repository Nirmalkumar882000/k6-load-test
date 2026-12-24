#!/usr/bin/env node
/**
 * Full Test Suite Runner for Any Individual API or All Registered APIs
 * Runs Smoke, Load (Tiered), Stress, Spike, and Endurance (Soak) tests sequentially
 * and produces an individual HTML/JSON/CSV report for each (API, testType).
 *
 * Usage:
 *   npm run test:suite:login
 *   npm run test:suite:all
 *   npm run test:suite -- --url https://example.com/api/health --method GET
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const rawArgs = process.argv.slice(2);
const runAllApis = rawArgs.includes('--all');
const passThroughArgs = rawArgs.filter((a) => a !== '--all');

const testTypes = ['smoke', 'load', 'stress', 'spike', 'endurance'];
const results = [];

let apiTargets = [];
if (runAllApis) {
  const regPath = path.join(ROOT_DIR, 'config', 'apis', 'registry.json');
  const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'));
  apiTargets = (reg.apis || []).map((id) => ({ label: id, extraArgs: ['--api', id] }));
} else {
  apiTargets = [{ label: 'selected-api', extraArgs: [] }];
}

console.log('======================================================================');
console.log('  Kanchi School — Running Full API Performance Suite (5 Test Types)');
console.log('  Types: smoke | load (tiered) | stress | spike | endurance (soak)');
console.log('======================================================================\n');

for (const target of apiTargets) {
  for (const type of testTypes) {
    console.log(`\n>>> Running [${target.label.toUpperCase()} | ${type.toUpperCase()}] test...`);
    const cmdArgs = [
      path.join(ROOT_DIR, 'scripts', 'run-test.js'),
      '--type',
      type,
      '--yes',
      ...target.extraArgs,
      ...passThroughArgs,
    ];
    const res = spawnSync(process.execPath, cmdArgs, { stdio: 'inherit' });
    results.push({ api: target.label, type, exitCode: res.status || 0 });
  }
}

console.log('\n======================================================================');
console.log('  Suite Execution Summary (Individual Reports Generated per Run)');
console.log('======================================================================');
for (const r of results) {
  console.log(`  - ${r.api.padEnd(14)} | ${r.type.toUpperCase().padEnd(10)} | exitCode=${r.exitCode}`);
}

spawnSync(process.execPath, [path.join(ROOT_DIR, 'scripts', 'compare-reports.js')], { stdio: 'inherit' });
