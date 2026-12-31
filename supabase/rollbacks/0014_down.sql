-- Rollback (DOWN) script for 0014_analytics_admin_student_only.sql
-- Re-applies the 0009 definition of get_admin_usage_analytics(timestamptz).

begin;
set local lock_timeout = '3s';

-- Re-run supabase/migrations/0009_admin_usage_analytics_rpc.sql manually if rollback is needed.
select 'Rollback note: re-run 0009_admin_usage_analytics_rpc.sql to restore prior RPC body.' as notice;

commit;
