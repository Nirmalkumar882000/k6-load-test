#!/usr/bin/env node
/**
 * Generates synthetic test user accounts for K6 load testing.
 * Ensures at least 1,000 unique synthetic accounts exist in data/users.csv
 * without ever using real student or staff credentials.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const COUNT = parseInt(process.env.TEST_USER_COUNT || '1000', 10);
const DEFAULT_PASSWORD = process.env.TEST_PASSWORD || 'PerfTest_Password_2026!';
const OUT_FILE = path.resolve(__dirname, '..', 'data', 'users.csv');

const roles = ['student', 'teacher', 'parent'];
const classes = ['CLASS-10A', 'CLASS-10B', 'CLASS-11A', 'CLASS-11B', 'CLASS-12A'];

const lines = ['username,email,mobile,password,role,classId,studentCode'];

for (let i = 1; i <= COUNT; i++) {
  const padded = String(i).padStart(4, '0');
  const username = `perf_user_${padded}`;
  const email = `${username}@kanchischool.test`;
  const mobile = String(9000000000 + i);
  const role = roles[i % roles.length];
  const classId = classes[i % classes.length];
  const studentCode = `PERF-STU-${padded}`;
  lines.push(`${username},${email},${mobile},${DEFAULT_PASSWORD},${role},${classId},${studentCode}`);
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, lines.join('\n') + '\n', 'utf8');
console.log(`Generated ${COUNT} synthetic test accounts in ${OUT_FILE}`);
