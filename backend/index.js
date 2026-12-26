#!/usr/bin/env node
/**
 * Kanchi School K6 Performance Testing Platform - Server Entrypoint
 */
'use strict';

const http = require('http');
const path = require('path');
const { handleCorsPreflight, sendJson, serveStaticFrontend } = require('./utils/http.util');
const { dispatchApiRoute } = require('./routes/api.routes');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'frontend', 'dist');
const PORT = parseInt(process.env.UI_API_PORT || '4000', 10);

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(res);
  }

  const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  try {
    if (pathname.startsWith('/api/')) {
      const handled = await dispatchApiRoute(req, res, pathname);
      if (handled !== false) return;
      return sendJson(res, 404, { error: 'API route not found' });
    }

    if (serveStaticFrontend(DIST_DIR, pathname, res)) {
      return;
    }

    return sendJson(res, 404, { error: 'Frontend build not found. Run: npm run ui:build or npm run dev' });
  } catch (err) {
    return sendJson(res, err.statusCode || 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, () => {
  console.log(`K6 Performance Platform Backend API listening on http://localhost:${PORT}`);
});
