'use strict';

const { MongoClient } = require('mongodb');
const { BaseDatabaseAdapter } = require('./base.adapter');

const TEST_COLLECTION = 'kanchi_k6_test_users';

class MongodbAdapter extends BaseDatabaseAdapter {
  buildUri() {
    if (this.config.uri) return this.config.uri;
    const auth = this.config.username
      ? `${encodeURIComponent(this.config.username)}:${encodeURIComponent(this.config.password || '')}@`
      : '';
    const host = this.config.host || 'localhost';
    const port = this.config.port || 27017;
    const authSource = this.config.authSource ? `?authSource=${encodeURIComponent(this.config.authSource)}` : '';
    return `mongodb://${auth}${host}:${port}/${encodeURIComponent(this.config.database || 'kanchi_k6_test')}${authSource}`;
  }

  async connect() {
    if (this.client) return this.client;
    const uri = this.buildUri();
    const opts = {
      maxPoolSize: this.config.poolSize || 10,
      serverSelectionTimeoutMS: this.config.connectTimeoutMs || 5000,
      connectTimeoutMS: this.config.connectTimeoutMs || 5000,
    };
    if (this.config.tls) opts.tls = true;

    this.client = new MongoClient(uri, opts);
    await this.client.connect();
    return this.client;
  }

  async disconnect() {
    if (this.client) {
      await this.client.close();
      this.client = null;
    }
  }

  getDb() {
    return this.client.db(this.config.database || 'kanchi_k6_test');
  }

  async testConnection() {
    const start = performance.now();
    await this.connect();
    await this.getDb().command({ ping: 1 });
    const latencyMs = Number((performance.now() - start).toFixed(2));
    const version = await this.getDatabaseVersion();
    const metrics = await this.getConnectionMetrics();
    return { connected: true, latencyMs, version, metrics };
  }

  async getDatabaseVersion() {
    await this.connect();
    const info = await this.getDb().command({ buildInfo: 1 });
    return `MongoDB ${info.version || 'unknown'}`;
  }

  async getConnectionMetrics() {
    await this.connect();
    try {
      const status = await this.getDb().admin().serverStatus();
      const conns = status.connections || {};
      const curr = conns.current || 0;
      const avail = conns.available || 0;
      const maxC = curr + avail;
      return {
        maxConnections: maxC,
        totalConnections: curr,
        activeConnections: conns.active || curr,
        idleConnections: Math.max(0, curr - (conns.active || 0)),
        utilizationPercent: maxC > 0 ? Number(((curr * 100) / maxC).toFixed(2)) : 0,
      };
    } catch (_) {
      return {
        maxConnections: null,
        totalConnections: null,
        activeConnections: null,
        idleConnections: null,
        utilizationPercent: null,
        note: 'serverStatus requires admin privileges (e.g., Atlas shared tiers restrict it).',
      };
    }
  }

  async ensureTestSchema() {
    await this.connect();
    const col = this.getDb().collection(TEST_COLLECTION);
    await col.createIndex({ test_run_id: 1 });
    await col.createIndex({ user_id: 1 });
  }

  async insertTestData(rows, batchSize = 100) {
    await this.ensureTestSchema();
    const col = this.getDb().collection(TEST_COLLECTION);
    let inserted = 0;

    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize).map((r) => ({
        user_id: r.userId,
        username: r.username,
        email: r.email,
        mobile: r.mobile,
        role: r.role,
        created_at: new Date(r.createdAt),
        test_run_id: r.testRunId,
      }));
      await col.insertMany(batch, { ordered: false });
      inserted += batch.length;
    }
    return { inserted, collection: TEST_COLLECTION };
  }

  async queryTestData(testRunId, limit = 50) {
    await this.ensureTestSchema();
    const col = this.getDb().collection(TEST_COLLECTION);
    const filter = testRunId ? { test_run_id: testRunId } : {};
    return col.find(filter, { projection: { _id: 0 } }).limit(Number(limit)).toArray();
  }

  async updateTestRecord(userId, newRole = 'verified_perf') {
    await this.connect();
    const col = this.getDb().collection(TEST_COLLECTION);
    const res = await col.updateOne({ user_id: userId }, { $set: { role: newRole } });
    return { updated: res.modifiedCount || 0 };
  }

  async deleteTestRecord(userId) {
    await this.connect();
    const col = this.getDb().collection(TEST_COLLECTION);
    const res = await col.deleteOne({ user_id: userId });
    return { deleted: res.deletedCount || 0 };
  }

  async countTestData(testRunId) {
    await this.ensureTestSchema();
    const col = this.getDb().collection(TEST_COLLECTION);
    const filter = testRunId ? { test_run_id: testRunId } : {};
    return col.countDocuments(filter);
  }

  async cleanupTestData(testRunId) {
    await this.ensureTestSchema();
    const col = this.getDb().collection(TEST_COLLECTION);
    const filter = testRunId ? { test_run_id: testRunId } : {};
    const res = await col.deleteMany(filter);
    return { deleted: res.deletedCount || 0, collection: TEST_COLLECTION };
  }
}

module.exports = { MongodbAdapter };
