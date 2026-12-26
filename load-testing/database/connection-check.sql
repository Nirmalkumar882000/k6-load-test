-- ============================================================================
-- PostgreSQL Connection & Database Health Check (Read-Only)
-- Uses: pg_stat_activity, pg_settings, pg_stat_database
-- ============================================================================

SELECT
  NOW() AS collected_at,
  current_database() AS database_name,
  (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections,
  (SELECT COUNT(*)::int FROM pg_stat_activity) AS total_connections,
  (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'active') AS active_connections,
  (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'idle') AS idle_connections,
  (SELECT COUNT(*)::int FROM pg_stat_activity WHERE state = 'idle in transaction') AS idle_in_transaction,
  ROUND(
    (SELECT COUNT(*)::numeric FROM pg_stat_activity) * 100.0 /
    NULLIF((SELECT setting::numeric FROM pg_settings WHERE name = 'max_connections'), 0),
    2
  ) AS connection_utilization_pct,
  (SELECT COALESCE(xact_commit, 0) FROM pg_stat_database WHERE datname = current_database()) AS xact_commit,
  (SELECT COALESCE(xact_rollback, 0) FROM pg_stat_database WHERE datname = current_database()) AS xact_rollback,
  (SELECT COALESCE(deadlocks, 0) FROM pg_stat_database WHERE datname = current_database()) AS deadlocks,
  (SELECT COALESCE(blks_hit, 0) FROM pg_stat_database WHERE datname = current_database()) AS blks_hit,
  (SELECT COALESCE(blks_read, 0) FROM pg_stat_database WHERE datname = current_database()) AS blks_read;
