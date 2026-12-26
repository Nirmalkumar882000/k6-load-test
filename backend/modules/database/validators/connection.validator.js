'use strict';

const ALLOWED_TYPES = new Set(['postgres', 'mariadb', 'mongodb', 'mysql']);

function validateConnectionConfig(input = {}) {
  const type = String(input.type || '').toLowerCase();
  if (!ALLOWED_TYPES.has(type)) {
    throw new Error(`Unsupported database type "${input.type}". Supported: postgres, mariadb, mysql, mongodb`);
  }

  const sanitized = {
    id: input.id ? String(input.id).trim() : undefined,
    name: String(input.name || `${type.toUpperCase()} Connection`).trim().slice(0, 80),
    type,
    poolSize: Math.min(100, Math.max(1, parseInt(input.poolSize || '10', 10))),
    connectTimeoutMs: Math.min(30000, Math.max(1000, parseInt(input.connectTimeoutMs || '5000', 10))),
  };

  if (type === 'mongodb') {
    const uri = String(input.uri || '').trim();
    if (uri) {
      if (!/^mongodb(\+srv)?:\/\//i.test(uri)) {
        throw new Error('MongoDB URI must start with mongodb:// or mongodb+srv://');
      }
      sanitized.uri = uri;
      sanitized.database = String(input.database || 'kanchi_k6_test').trim();
    } else {
      sanitized.host = String(input.host || 'localhost').trim();
      sanitized.port = parseInt(input.port || '27017', 10);
      sanitized.database = String(input.database || 'kanchi_k6_test').trim();
      sanitized.username = String(input.username || '').trim();
      sanitized.password = String(input.password || '');
      sanitized.authSource = String(input.authSource || 'admin').trim();
      sanitized.tls = Boolean(input.tls);
    }
    return sanitized;
  }

  const defaultPort = type === 'postgres' ? 5432 : 3306;
  sanitized.host = String(input.host || 'localhost').trim();
  sanitized.port = parseInt(input.port || String(defaultPort), 10);
  if (Number.isNaN(sanitized.port) || sanitized.port < 1 || sanitized.port > 65535) {
    throw new Error('Port must be between 1 and 65535');
  }
  sanitized.database = String(input.database || '').trim();
  if (!sanitized.database) {
    throw new Error('Database name is required');
  }
  sanitized.username = String(input.username || '').trim();
  if (!sanitized.username) {
    throw new Error('Username is required');
  }
  sanitized.password = String(input.password || '');
  sanitized.ssl = Boolean(input.ssl || (input.sslMode && input.sslMode !== 'disable'));
  sanitized.sslMode = String(input.sslMode || (sanitized.ssl ? 'require' : 'disable'));
  return sanitized;
}

module.exports = {
  ALLOWED_TYPES,
  validateConnectionConfig,
};
