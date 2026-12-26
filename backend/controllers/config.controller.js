'use strict';

const { sendJson, readBody } = require('../utils/http.util');
const configService = require('../services/config.service');

async function getConfigs(_req, res) {
  return sendJson(res, 200, configService.getAllConfigs());
}

async function saveApi(req, res) {
  const body = await readBody(req);
  const result = configService.saveApiConfig(body);
  return sendJson(res, 200, result);
}

module.exports = {
  getConfigs,
  saveApi,
};
