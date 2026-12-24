#!/usr/bin/env node
/**
 * Lightweight Local Mock NestJS-Compatible API Server
 * Used for Stage 10 framework verification when the full Kanchi School NestJS
 * backend is not running locally.
 */
'use strict';

const http = require('http');
const crypto = require('crypto');

const PORT = parseInt(process.env.MOCK_PORT || '3000', 10);

function makeJwt(username) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const payload = Buffer.from(JSON.stringify({ sub: username, role: 'student', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', 'mock-secret').update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}');
        const loginId = body.email || body.username || '';
        if (!loginId || loginId.includes('invalid')) {
          return sendJson(res, 401, { statusCode: 401, message: 'Invalid credentials' });
        }
        return sendJson(res, 200, {
          accessToken: makeJwt(loginId),
          tokenType: 'Bearer',
          expiresIn: 3600,
        });
      } catch (_) {
        return sendJson(res, 400, { statusCode: 400, message: 'Bad request' });
      }
    });
    return;
  }

  // Protected endpoints require Bearer token
  const auth = req.headers['authorization'] || '';
  if (!auth.startsWith('Bearer ') || auth.includes('invalid.jwt.token')) {
    return sendJson(res, 401, { statusCode: 401, message: 'Unauthorized' });
  }

  if (req.method === 'GET' && url.pathname === '/api/students') {
    return sendJson(res, 200, {
      data: [
        { id: 1, studentCode: 'PERF-STU-0001', grade: '10', section: 'A' },
        { id: 2, studentCode: 'PERF-STU-0002', grade: '10', section: 'A' },
      ],
      meta: { page: 1, limit: 20, total: 2 },
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/attendance') {
    return sendJson(res, 200, {
      data: [{ classId: url.searchParams.get('classId') || 'CLASS-10A', presentCount: 38, absentCount: 2 }],
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/results') {
    return sendJson(res, 200, {
      data: [{ term: url.searchParams.get('term') || '2026-T2', subject: 'MATH-101', averageScore: 84.5 }],
    });
  }

  return sendJson(res, 404, { statusCode: 404, message: 'Not Found' });
});

server.listen(PORT, () => {
  console.log(`Mock Kanchi School API server listening on http://localhost:${PORT}`);
});
