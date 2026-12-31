-- Migration 0013: Streamline College Services to 4 Active Services (Forward-Only, Data-Safe)
-- CampusGenie Assistance
--
-- Deployed migration 0012_college_services.sql was verified live and is NOT modified.
-- This forward migration:
--   1. Preserves ALL existing tables & data (zero DROP TABLE / TRUNCATE).
--   2. Updates CHECK constraints for the 4 active College Services:
--        - Notice Board categories (5)
--        - Academic Calendar categories (8)
--        - Complaint Management categories (7) & statuses (5), plus rejection_reason
--        - Library Services availability_status, borrowing_guidelines, and resources
--   3. Adds admin-only aggregate overview RPC `get_college_services_overview_stats()`
--      using real Supabase database counts (never uses `current_user`).
--   4. Uses `lock_timeout`, `statement_timeout`, and `NOT VALID` + `VALIDATE CONSTRAINT`.

begin;

set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- ---------------------------------------------------------------------------
-- 1. Notice Board: update categories to exact 5 values
-- ---------------------------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.notices'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%category%'
  loop
    execute format('alter table public.notices drop constraint %I', c.conname);
  end loop;
end $$;

update public.notices
set category = 'General'
where category not in ('General', 'Examination', 'Academic', 'Events', 'Important Announcements');

alter table public.notices
  add constraint notices_category_v2_check
  check (category in ('General', 'Examination', 'Academic', 'Events', 'Important Announcements'))
  not valid;

alter table public.notices validate constraint notices_category_v2_check;

-- ---------------------------------------------------------------------------
-- 2. Academic Calendar: update categories to exact 8 values
-- ---------------------------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.academic_events'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%category%'
  loop
    execute format('alter table public.academic_events drop constraint %I', c.conname);
  end loop;
end $$;

update public.academic_events
set category = case category
  when 'Registration Deadline' then 'Registration'
  when 'College Event' then 'College Events'
  when 'Academic' then 'Other Academic Activities'
  else category
end
where category in ('Registration Deadline', 'College Event', 'Academic');

update public.academic_events
set category = 'Other Academic Activities'
where category not in (
  'Examination',
  'Internal Assessment',
  'Semester',
  'Holiday',
  'College Events',
  'Assignment Deadline',
  'Registration',
  'Other Academic Activities'
);

alter table public.academic_events
  add constraint academic_events_category_v2_check
  check (category in (
    'Examination',
    'Internal Assessment',
    'Semester',
    'Holiday',
    'College Events',
    'Assignment Deadline',
    'Registration',
    'Other Academic Activities'
  ))
  not valid;

alter table public.academic_events validate constraint academic_events_category_v2_check;

-- ---------------------------------------------------------------------------
-- 3. Complaint Management: 7 categories (no Faculty), 5 statuses, rejection_reason
-- ---------------------------------------------------------------------------
alter table public.complaints
  add column if not exists rejection_reason text;

do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.complaints'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%category%'
        or pg_get_constraintdef(oid) ilike '%status%'
      )
  loop
    execute format('alter table public.complaints drop constraint %I', c.conname);
  end loop;
end $$;

update public.complaints
set category = 'Academics'
where category = 'Faculty';

update public.complaints
set category = 'Other'
where category not in ('Infrastructure', 'Academics', 'Transportation', 'Hostel', 'Library', 'IT Services', 'Other');

update public.complaints
set status = case status
  when 'Assigned' then 'In Progress'
  when 'Closed' then 'Resolved'
  else status
end
where status in ('Assigned', 'Closed');

update public.complaints
set status = 'Under Review'
where status not in ('Submitted', 'Under Review', 'In Progress', 'Resolved', 'Rejected');

alter table public.complaints
  add constraint complaints_category_v2_check
  check (category in ('Infrastructure', 'Academics', 'Transportation', 'Hostel', 'Library', 'IT Services', 'Other'))
  not valid;

alter table public.complaints validate constraint complaints_category_v2_check;

alter table public.complaints
  add constraint complaints_status_v2_check
  check (status in ('Submitted', 'Under Review', 'In Progress', 'Resolved', 'Rejected'))
  not valid;

alter table public.complaints validate constraint complaints_status_v2_check;

-- Ensure student trigger also guards rejection_reason
create or replace function public.protect_complaint_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_trusted_actor() then
    if tg_op = 'INSERT' then
      if new.user_id <> auth.uid() then
        raise exception 'Forbidden: cannot submit a complaint for another user.';
      end if;
      if new.status <> 'Submitted'
         or new.admin_response is not null
         or new.rejection_reason is not null
         or new.assigned_department is not null
      then
        raise exception 'Forbidden: students cannot set admin complaint fields.';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.user_id <> old.user_id
         or new.status is distinct from old.status
         or new.admin_response is distinct from old.admin_response
         or new.rejection_reason is distinct from old.rejection_reason
         or new.assigned_department is distinct from old.assigned_department
         or new.priority is distinct from old.priority
      then
        raise exception 'Forbidden: students may only add follow-up notes to their own complaints.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Library Services: availability_status, borrowing_guidelines, resources
-- ---------------------------------------------------------------------------
alter table public.library_books
  add column if not exists availability_status text not null default 'Available';

do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.library_books'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%availability_status%'
  loop
    execute format('alter table public.library_books drop constraint %I', c.conname);
  end loop;
end $$;

update public.library_books
set availability_status = case
  when available_copies <= 0 then 'Unavailable'
  when available_copies <= 2 then 'Limited'
  else 'Available'
end;

alter table public.library_books
  add constraint library_books_availability_status_check
  check (availability_status in ('Available', 'Limited', 'Unavailable'))
  not valid;

alter table public.library_books validate constraint library_books_availability_status_check;

alter table public.library_info
  add column if not exists borrowing_guidelines text not null default '',
  add column if not exists resources text not null default '';

-- ---------------------------------------------------------------------------
-- 5. Admin-Only Aggregate Overview RPC for the 4 College Services
-- ---------------------------------------------------------------------------
create or replace function public.get_college_services_overview_stats()
returns table (
  published_notices bigint,
  upcoming_academic_events bigint,
  total_complaints bigint,
  pending_complaints bigint,
  resolved_complaints bigint,
  total_books bigint
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden: admin role required.';
  end if;

  return query
  select
    (select count(*) from public.notices where status = 'published'),
    (select count(*) from public.academic_events where status = 'published' and end_at >= now()),
    (select count(*) from public.complaints),
    (select count(*) from public.complaints where status in ('Submitted', 'Under Review', 'In Progress')),
    (select count(*) from public.complaints where status = 'Resolved'),
    (select count(*) from public.library_books);
end;
$$;

revoke all on function public.get_college_services_overview_stats() from public, anon;
grant execute on function public.get_college_services_overview_stats() to authenticated, service_role;

-- Helpful partial index for pending complaints & upcoming events
create index if not exists idx_complaints_pending
  on public.complaints (created_at desc)
  where status in ('Submitted', 'Under Review', 'In Progress');

create index if not exists idx_academic_events_published_end
  on public.academic_events (end_at asc)
  where status = 'published';

commit;

-- Immediately refresh PostgREST schema cache so new columns & RPCs are visible
notify pgrst, 'reload schema';
