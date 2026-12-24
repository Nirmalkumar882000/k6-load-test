-- ============================================================================
-- Cleanup ONLY synthetic performance-testing accounts
-- ============================================================================
BEGIN;
DELETE FROM users WHERE email LIKE 'perf_user_%@kanchischool.test' OR mobile LIKE '900000%';
COMMIT;
