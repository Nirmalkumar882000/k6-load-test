#!/usr/bin/env node
/**
 * Cross-platform launcher for the Docker monitor.
 * Runs docker-monitor.ps1 on Windows and docker-monitor.sh everywhere else.
 * Extra arguments are passed through, e.g. `npm run monitor:docker -- --once`.
 */
'use strict';

const { spawn } = require('child_process');
const path = require('path');

const monitoringDir = path.join(__dirname, '..', 'monitoring');
const once = process.argv.includes('--once');
const passThrough = process.argv.slice(2).filter((a) => a !== '--once');

let cmd;
let args;
if (process.platform === 'win32') {
  cmd = 'powershell';
  args = ['-ExecutionPolicy', 'Bypass', '-File', path.join(monitoringDir, 'docker-monitor.ps1')];
  if (once) args.push('-Once');
} else {
  cmd = 'bash';
  args = [path.join(monitoringDir, 'docker-monitor.sh')];
  if (once) args.push('1');
}
args.push(...passThrough);

const child = spawn(cmd, args, { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
child.on('error', (err) => {
  console.error(`Failed to start Docker monitor: ${err.message}`);
  process.exit(1);
});
