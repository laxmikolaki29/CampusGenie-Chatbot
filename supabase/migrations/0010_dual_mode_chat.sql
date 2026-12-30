-- Migration 0010: Dual-Mode AI Chatbot (`mode` column + independent usage telemetry)
-- CampusGenie Assistance
--
-- Safety invariants:
-- 1. Reuses existing `public.chat_messages` table — zero duplicate conversation tables.
-- 2. Adds `mode` as nullable text with default 'rag' (metadata-only on Postgres 11+)
--    and validates CHECK via NOT VALID + VALIDATE CONSTRAINT to avoid long locks.
-- 3. Expands `usage_logs.request_type` non-blockingly to track 'closed_book_chat'
--    independently from RAG 'chat' usage.

begin;

set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- 1. Add answering mode column to existing chat_messages
alter table public.chat_messages
  add column if not exists mode text default 'rag';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chat_messages_mode_check'
      and conrelid = 'public.chat_messages'::regclass
  ) then
    alter table public.chat_messages
      add constraint chat_messages_mode_check
      check (mode is null or mode in ('rag', 'closed-book'))
      not valid;
  end if;
end $$;

alter table public.chat_messages
  validate constraint chat_messages_mode_check;

create index if not exists idx_chat_messages_mode
  on public.chat_messages (mode)
  where mode is not null;

-- 2. Zero-downtime expand/validate on usage_logs.request_type to include 'closed_book_chat'
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'usage_logs_request_type_check_v3'
      and conrelid = 'public.usage_logs'::regclass
  ) then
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
          'study',
          'pyq'
        )
      )
      not valid;
  end if;
end $$;

alter table public.usage_logs
  validate constraint usage_logs_request_type_check_v3;

alter table public.usage_logs
  drop constraint if exists usage_logs_request_type_check_v2;
alter table public.usage_logs
  drop constraint if exists usage_logs_request_type_check;

commit;
