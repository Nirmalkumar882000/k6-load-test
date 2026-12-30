'use strict';

const fs = require('fs');
const path = require('path');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json' }, CORS_HEADERS));
  res.end(body);
}

function handleCorsPreflight(res) {
  res.writeHead(204, CORS_HEADERS);
  res.end();
}

function readBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error('Invalid JSON body'));
      }
    });
  });
}

function safeReadJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function serveStaticFrontend(distDir, pathname, res) {
  if (!fs.existsSync(distDir)) return false;
  let filePath = path.join(distDir, pathname === '/' ? 'index.html' : pathname);
  let status = 200;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // A missing file (e.g. /assets/old.js) is a real 404. Any other unknown address gets the app, which shows
    // its own "page not found" screen, but with a 404 status.
    if (path.extname(pathname)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return true;
    }
    filePath = path.join(distDir, 'index.html');
    status = pathname === '/' || pathname === '/index.html' ? 200 : 404;
  }
  const ext = path.extname(filePath);
  res.writeHead(status, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

module.exports = {
  CORS_HEADERS,
  sendJson,
  handleCorsPreflight,
  readBody,
  safeReadJson,
  serveStaticFrontend,
};
