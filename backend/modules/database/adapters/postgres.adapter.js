'use strict';

const { Pool } = require('pg');
const { BaseDatabaseAdapter } = require('./base.adapter');

const TEST_TABLE = 'kanchi_k6_test_users';

class PostgresAdapter extends BaseDatabaseAdapter {
  async connect() {
    if (this.client) return this.client;
    this.client = new Pool({
      host: this.config.host,
      port: this.config.port,
      database: this.config.database,
      user: this.config.username,
      password: this.config.password,
      max: this.config.poolSize || 10,
      connectionTimeoutMillis: this.config.connectTimeoutMs || 5000,
      ssl: this.config.ssl ? { rejectUnauthorized: false } : false,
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
    const res = await pool.query('SELECT version() AS v');
    return (res.rows[0] && res.rows[0].v) || 'PostgreSQL';
  }

  async getConnectionMetrics() {
    const pool = await this.connect();
    const res = await pool.query(`
      SELECT
        (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections,
        (SELECT COUNT(*)::int FROM pg_stat_activity) AS total_connections,
        (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'active') AS active_connections,
        (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'idle') AS idle_connections
    `);
    const row = res.rows[0] || {};
    const maxC = row.max_connections || 100;
    const totC = row.total_connections || 0;
    return {
      maxConnections: maxC,
      totalConnections: totC,
      activeConnections: row.active_connections || 0,
      idleConnections: row.idle_connections || 0,
      utilizationPercent: Number(((totC * 100) / Math.max(1, maxC)).toFixed(2)),
    };
  }

  async ensureTestSchema() {
    const pool = await this.connect();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ${TEST_TABLE} (
        id SERIAL PRIMARY KEY,
        user_id VARCHAR(64) NOT NULL,
        username VARCHAR(120) NOT NULL,
        email VARCHAR(180) NOT NULL,
        mobile VARCHAR(32) NOT NULL,
        role VARCHAR(40) NOT NULL,
        created_at TIMESTAMP NOT NULL,
        test_run_id VARCHAR(80) NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_k6_pg_run_id ON ${TEST_TABLE} (test_run_id);
    `);
  }

  async insertTestData(rows, batchSize = 100) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    let inserted = 0;

    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const values = [];
      const placeholders = batch.map((r, idx) => {
        const base = idx * 7;
        values.push(r.userId, r.username, r.email, r.mobile, r.role, r.createdAt, r.testRunId);
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7})`;
      });
      await pool.query(
        `INSERT INTO ${TEST_TABLE} (user_id, username, email, mobile, role, created_at, test_run_id) VALUES ${placeholders.join(',')}`,
        values
      );
      inserted += batch.length;
    }
    return { inserted, table: TEST_TABLE };
  }

  async queryTestData(testRunId, limit = 50) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    if (testRunId) {
      const res = await pool.query(
        `SELECT user_id, username, email, mobile, role, created_at, test_run_id FROM ${TEST_TABLE} WHERE test_run_id = $1 LIMIT $2`,
        [testRunId, limit]
      );
      return res.rows;
    }
    const res = await pool.query(
      `SELECT user_id, username, email, mobile, role, created_at, test_run_id FROM ${TEST_TABLE} LIMIT $1`,
      [limit]
    );
    return res.rows;
  }

  async updateTestRecord(userId, newRole = 'verified_perf') {
    const pool = await this.connect();
    const res = await pool.query(
      `UPDATE ${TEST_TABLE} SET role = $1 WHERE user_id = $2`,
      [newRole, userId]
    );
    return { updated: res.rowCount || 0 };
  }

  async deleteTestRecord(userId) {
    const pool = await this.connect();
    const res = await pool.query(`DELETE FROM ${TEST_TABLE} WHERE user_id = $1`, [userId]);
    return { deleted: res.rowCount || 0 };
  }

  async countTestData(testRunId) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    if (testRunId) {
      const res = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${TEST_TABLE} WHERE test_run_id = $1`, [testRunId]);
      return res.rows[0].cnt;
    }
    const res = await pool.query(`SELECT COUNT(*)::int AS cnt FROM ${TEST_TABLE}`);
    return res.rows[0].cnt;
  }

  async cleanupTestData(testRunId) {
    await this.ensureTestSchema();
    const pool = await this.connect();
    if (testRunId) {
      const res = await pool.query(`DELETE FROM ${TEST_TABLE} WHERE test_run_id = $1`, [testRunId]);
      return { deleted: res.rowCount || 0, table: TEST_TABLE };
    }
    const res = await pool.query(`DELETE FROM ${TEST_TABLE}`);
    return { deleted: res.rowCount || 0, table: TEST_TABLE };
  }
}

module.exports = { PostgresAdapter };
