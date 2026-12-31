-- Migration 0011: AI Image Generation Usage Telemetry
-- CampusGenie Assistance
--
-- Reuses existing `public.chat_images` table & private `campus-images` bucket (from 0005).
-- Zero new tables! Non-blockingly adds 'image_gen' to `usage_logs.request_type` for
-- independent image-generation rate limiting & admin analytics.

begin;

set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'usage_logs_request_type_check_v4'
      and conrelid = 'public.usage_logs'::regclass
  ) then
    alter table public.usage_logs
      add constraint usage_logs_request_type_check_v4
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
  end if;
end $$;

alter table public.usage_logs
  validate constraint usage_logs_request_type_check_v4;

alter table public.usage_logs
  drop constraint if exists usage_logs_request_type_check_v3;
alter table public.usage_logs
  drop constraint if exists usage_logs_request_type_check_v2;
alter table public.usage_logs
  drop constraint if exists usage_logs_request_type_check;

commit;
