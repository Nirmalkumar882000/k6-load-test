-- ============================================================================
-- PostgreSQL Connection Pool & Lock Contention Check (Read-Only)
-- Uses: pg_stat_activity, pg_locks
-- ============================================================================

-- Connection distribution by application_name and state (useful for TypeORM pools)
SELECT
  COALESCE(NULLIF(application_name, ''), 'unknown') AS application_name,
  usename,
  state,
  COUNT(*)::int AS connection_count
FROM pg_stat_activity
GROUP BY application_name, usename, state
ORDER BY connection_count DESC;

-- Blocked locks count and details
SELECT
  COUNT(*)::int AS blocked_locks_count
FROM pg_locks blocked_locks
JOIN pg_stat_activity blocked_activity ON blocked_activity.pid = blocked_locks.pid
WHERE NOT blocked_locks.granted;
