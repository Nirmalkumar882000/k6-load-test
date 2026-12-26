'use strict';

const mysql = require('mysql2/promise');
const { BaseDatabaseAdapter } = require('./base.adapter');

const TEST_TABLE = 'kanchi_k6_test_users';

class MysqlAdapter extends BaseDatabaseAdapter {
  async connect() {
    if (this.client) return this.client;
    this.client = mysql.createPool({
      host: this.config.host,
      port: this.config.port || 3306,
      database: this.config.database,
      user: this.config.username,
      password: this.config.password,
      connectionLimit: this.config.poolSize || 10,
      connectTimeout: this.config.connectTimeoutMs || 5000,
      ssl: this.config.ssl ? { rejectUnauthorized: false } : undefined,
    });
    return this.client;
  }

  async disconnect() {
    if (this.client) {
      await this.client.end();
      this.client = null;
    }
  }

  async testConnection() {
    const start = performance.now();
    const pool = await this.connect();
    await pool.query('SELECT 1 AS ok');
    const latencyMs = Number((performance.now() - start).toFixed(2));
    const version = await this.getDatabaseVersion();
    const metrics = await this.getConnectionMetrics();
    return { connected: true, latencyMs, version, metrics };
  }

  async getDatabaseVersion() {
    const pool = await this.connect();
    const [rows] = await pool.query('SELECT VERSION() AS v');
    return (rows[0] && rows[0].v) || 'MySQL';
  }

  async getConnectionMetrics() {
    const pool = await this.connect();
    const [maxRows] = await pool.query("SHOW VARIABLES LIKE 'max_connections'");
    const [connRows] = await pool.query("SHOW STATUS LIKE 'Threads_connected'");
    const [runRows] = await pool.query("SHOW STATUS LIKE 'Threads_running'");
    const maxC = Number((maxRows[0] && maxRows[0].Value) || 151);
    const totC = Number((connRows[0] && connRows[0].Value) || 0);
    const actC = Number((runRows[0] && runRows[0].Value) || 0);
    return {
      maxConnections: maxC,
      totalConnections: totC,
      activeConnections: actC,
      idleConnections: Math.max(0, totC - actC),
      utilizationPercent: Number(((totC * 100) / Math.max(1, maxC)).toFixed(2)),
    };
  }

  async ensureTestSchema() {
    const pool = await this.connect();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ${TEST_TABLE} (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id VARCHAR(64) NOT NULL,
        username VARCHAR(120) NOT NULL,
        email VARCHAR(180) NOT NULL,
        mobile VARCHAR(32) NOT NULL,
        role VARCHAR(40) NOT NULL,
        created_at DATETIME NOT NULL,
        test_run_id VARCHAR(80) NOT NULL,
        INDEX idx_k6_mysql_run_id (test_run_id)
      )
    `);
  }

  async insertTestData(rows, batchSize = 100) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    let inserted = 0;

    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const values = batch.map((r) => [
        r.userId,
        r.username,
        r.email,
        r.mobile,
        r.role,
        new Date(r.createdAt),
        r.testRunId,
      ]);
      await pool.query(
        `INSERT INTO ${TEST_TABLE} (user_id, username, email, mobile, role, created_at, test_run_id) VALUES ?`,
        [values]
      );
      inserted += batch.length;
    }
    return { inserted, table: TEST_TABLE };
  }

  async queryTestData(testRunId, limit = 50) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    if (testRunId) {
      const [rows] = await pool.query(
        `SELECT user_id, username, email, mobile, role, created_at, test_run_id FROM ${TEST_TABLE} WHERE test_run_id = ? LIMIT ?`,
        [testRunId, Number(limit)]
      );
      return rows;
    }
    const [rows] = await pool.query(
      `SELECT user_id, username, email, mobile, role, created_at, test_run_id FROM ${TEST_TABLE} LIMIT ?`,
      [Number(limit)]
    );
    return rows;
  }

  async updateTestRecord(userId, newRole = 'verified_perf') {
    const pool = await this.connect();
    const [res] = await pool.query(`UPDATE ${TEST_TABLE} SET role = ? WHERE user_id = ?`, [newRole, userId]);
    return { updated: res.affectedRows || 0 };
  }

  async deleteTestRecord(userId) {
    const pool = await this.connect();
    const [res] = await pool.query(`DELETE FROM ${TEST_TABLE} WHERE user_id = ?`, [userId]);
    return { deleted: res.affectedRows || 0 };
  }

  async countTestData(testRunId) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    if (testRunId) {
      const [rows] = await pool.query(`SELECT COUNT(*) AS cnt FROM ${TEST_TABLE} WHERE test_run_id = ?`, [testRunId]);
      return Number(rows[0].cnt || 0);
    }
    const [rows] = await pool.query(`SELECT COUNT(*) AS cnt FROM ${TEST_TABLE}`);
    return Number(rows[0].cnt || 0);
  }

  async cleanupTestData(testRunId) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    if (testRunId) {
      const [res] = await pool.query(`DELETE FROM ${TEST_TABLE} WHERE test_run_id = ?`, [testRunId]);
      return { deleted: res.affectedRows || 0, table: TEST_TABLE };
    }
    const [res] = await pool.query(`DELETE FROM ${TEST_TABLE}`);
    return { deleted: res.affectedRows || 0, table: TEST_TABLE };
  }
}

module.exports = { MysqlAdapter };
