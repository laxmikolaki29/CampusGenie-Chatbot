-- Rollback (DOWN) script for 0011_image_generation_telemetry.sql
-- Kept in supabase/rollbacks/ so Supabase CLI never auto-runs it.

begin;
set local lock_timeout = '3s';

alter table public.usage_logs
  add constraint usage_logs_request_type_check_v3
  check (
    request_type in (
      'chat',
      'closed_book_chat',
      'embed',
      'planner',
      'translate',
      'upload',
      'image',
      'image_gen',
      'study',
      'pyq'
    )
  )
  not valid;
alter table public.usage_logs validate constraint usage_logs_request_type_check_v3;
alter table public.usage_logs drop constraint if exists usage_logs_request_type_check_v4;

commit;
