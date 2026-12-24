-- ============================================================================
-- PostgreSQL Slow Queries & Query Execution Statistics (Read-Only)
-- Uses: pg_stat_statements (if installed) and pg_stat_activity
-- ============================================================================

-- 1. Active queries running longer than 200ms
SELECT
  pid,
  usename,
  application_name,
  state,
  ROUND(EXTRACT(EPOCH FROM (NOW() - query_start)) * 1000, 2) AS duration_ms,
  wait_event_type,
  wait_event,
  LEFT(REGEXP_REPLACE(query, '\s+', ' ', 'g'), 200) AS query_snippet
FROM pg_stat_activity
WHERE state = 'active'
  AND query_start IS NOT NULL
  AND pid <> pg_backend_pid()
  AND EXTRACT(EPOCH FROM (NOW() - query_start)) * 1000 > 200
ORDER BY duration_ms DESC
LIMIT 20;

-- 2. Top slow queries from pg_stat_statements (requires extension enabled)
-- Run manually if pg_stat_statements is installed:
-- SELECT
--   calls,
--   ROUND(mean_exec_time::numeric, 2) AS avg_exec_time_ms,
--   ROUND(max_exec_time::numeric, 2) AS max_exec_time_ms,
--   ROUND(total_exec_time::numeric, 2) AS total_exec_time_ms,
--   rows,
--   LEFT(REGEXP_REPLACE(query, '\s+', ' ', 'g'), 200) AS query_snippet
-- FROM pg_stat_statements
-- ORDER BY mean_exec_time DESC
-- LIMIT 15;
