'use strict';

const { sendJson, readBody } = require('../utils/http.util');
const configService = require('../services/config.service');

async function generateUsers(req, res) {
  const body = await readBody(req);
  const result = configService.generateSyntheticUsers(body.count);
  return sendJson(res, 200, result);
}

async function uploadUsers(req, res) {
  const body = await readBody(req);
  const result = configService.saveUploadedUsersCsv(body.csv);
  return sendJson(res, 200, result);
}

module.exports = {
  generateUsers,
  uploadUsers,
};
