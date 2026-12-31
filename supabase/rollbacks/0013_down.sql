-- Rollback (DOWN) script for 0013_four_college_services.sql
-- Kept in supabase/rollbacks/ so Supabase CLI never auto-runs it.
-- Preserves all tables and records; reverses 0013 additions cleanly.

begin;
set local lock_timeout = '3s';

drop function if exists public.get_college_services_overview_stats();
drop index if exists public.idx_complaints_pending;
drop index if exists public.idx_academic_events_published_end;

alter table public.notices drop constraint if exists notices_category_v2_check;
alter table public.notices
  add constraint notices_category_check
  check (category in ('General', 'Examination', 'Academic', 'Departmental', 'Events', 'Placement', 'Administrative'))
  not valid;

alter table public.academic_events drop constraint if exists academic_events_category_v2_check;
alter table public.academic_events
  add constraint academic_events_category_check
  check (category in ('Semester', 'Examination', 'Holiday', 'Assignment Deadline', 'Registration Deadline', 'College Event', 'Academic'))
  not valid;

alter table public.complaints drop constraint if exists complaints_category_v2_check;
alter table public.complaints drop constraint if exists complaints_status_v2_check;
alter table public.complaints
  add constraint complaints_category_check
  check (category in ('Infrastructure', 'Hostel', 'Transportation', 'Academics', 'Faculty', 'Library', 'IT Services', 'Other'))
  not valid;
alter table public.complaints
  add constraint complaints_status_check
  check (status in ('Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Closed', 'Rejected'))
  not valid;
alter table public.complaints drop column if exists rejection_reason;

alter table public.library_books drop constraint if exists library_books_availability_status_check;
alter table public.library_books drop column if exists availability_status;

alter table public.library_info
  drop column if exists borrowing_guidelines,
  drop column if exists resources;

commit;
