-- Rollback (DOWN) script for 0010_dual_mode_chat.sql
-- Kept in supabase/rollbacks/ so Supabase CLI never auto-runs it.

begin;
set local lock_timeout = '3s';

drop index if exists public.idx_chat_messages_mode;

alter table public.chat_messages
  drop constraint if exists chat_messages_mode_check;

alter table public.chat_messages
  drop column if exists mode;

-- Preserve v2 constraint naming without failing if 'closed_book_chat' rows exist
alter table public.usage_logs
  add constraint usage_logs_request_type_check_v2
  check (
    request_type in (
      'chat',
      'closed_book_chat',
      'embed',
      'planner',
      'translate',
      'upload',
      'image',
      'study',
      'pyq'
    )
  )
  not valid;
alter table public.usage_logs validate constraint usage_logs_request_type_check_v2;
alter table public.usage_logs drop constraint if exists usage_logs_request_type_check_v3;

commit;
