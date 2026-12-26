'use strict';

const { sendJson, readBody } = require('../utils/http.util');
const dbService = require('../services/database.service');

async function testConnection(req, res) {
  const body = await readBody(req);
  const result = dbService.testPostgresConnection(body);
  return sendJson(res, 200, result);
}

async function seedUsers(req, res) {
  const body = await readBody(req);
  const result = dbService.seedSyntheticUsers(body);
  return sendJson(res, 200, result);
}

async function cleanupUsers(req, res) {
  const body = await readBody(req);
  const result = dbService.cleanupSyntheticUsers(body);
  return sendJson(res, 200, result);
}

module.exports = {
  testConnection,
  seedUsers,
  cleanupUsers,
};
