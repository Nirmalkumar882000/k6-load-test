'use strict';

/**
 * Common Interface for all Multi-Database Adapters
 * (PostgreSQL, MariaDB, MongoDB, MySQL)
 */
class BaseDatabaseAdapter {
  constructor(config) {
    this.config = config;
    this.client = null;
  }

  async connect() { throw new Error('connect() not implemented'); }
  async disconnect() { throw new Error('disconnect() not implemented'); }
  async testConnection() { throw new Error('testConnection() not implemented'); }
  async getDatabaseVersion() { throw new Error('getDatabaseVersion() not implemented'); }
  async getConnectionMetrics() { throw new Error('getConnectionMetrics() not implemented'); }
  async ensureTestSchema() { throw new Error('ensureTestSchema() not implemented'); }
  async insertTestData(_rows, _batchSize) { throw new Error('insertTestData() not implemented'); }
  async queryTestData(_testRunId, _limit) { throw new Error('queryTestData() not implemented'); }
  async updateTestRecord(_userId, _newRole) { throw new Error('updateTestRecord() not implemented'); }
  async deleteTestRecord(_userId) { throw new Error('deleteTestRecord() not implemented'); }
  async countTestData(_testRunId) { throw new Error('countTestData() not implemented'); }
  async cleanupTestData(_testRunId) { throw new Error('cleanupTestData() not implemented'); }
}

module.exports = { BaseDatabaseAdapter };
