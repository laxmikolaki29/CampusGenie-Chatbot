-- Rollback (DOWN) script for 0009_admin_usage_analytics_rpc.sql
-- Kept in supabase/rollbacks/ so Supabase CLI never auto-runs it.

begin;
set local lock_timeout = '3s';

drop function if exists public.get_admin_usage_analytics(timestamptz);

commit;
