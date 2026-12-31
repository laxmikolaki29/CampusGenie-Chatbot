-- Rollback (DOWN) script for 0012_college_services.sql
-- Kept in supabase/rollbacks/ so Supabase CLI never auto-runs it.
-- BACKUP WARNING: Export all college services tables & storage objects before running.

begin;
set local lock_timeout = '3s';

drop trigger if exists trg_notify_cert_status on public.certificate_requests;
drop trigger if exists trg_notify_complaint_status on public.complaints;
drop trigger if exists trg_notify_placement_status on public.placement_applications;
drop function if exists public.notify_service_status_change();

drop function if exists public.register_for_event(uuid);
drop function if exists public.get_event_registration_counts();

drop table if exists public.notifications;
drop table if exists public.placement_applications;
drop table if exists public.placement_opportunities;
drop table if exists public.library_info;
drop table if exists public.book_reservations;
drop table if exists public.library_books;
drop table if exists public.transport_stops;
drop table if exists public.transport_routes;
drop table if exists public.event_registrations;
drop table if exists public.lost_found_claims;
drop table if exists public.lost_found_items;
drop table if exists public.faculty_directory;
drop table if exists public.complaint_admin_notes;
drop table if exists public.complaints;
drop table if exists public.certificate_request_history;
drop table if exists public.certificate_requests;
drop table if exists public.academic_events;
drop table if exists public.notice_reads;
drop table if exists public.notices;

drop function if exists public.protect_certificate_privileged_fields();
drop function if exists public.protect_complaint_privileged_fields();
drop function if exists public.protect_lost_found_fields();
drop function if exists public.protect_placement_app_fields();
drop function if exists public.is_trusted_actor();

alter table public.events
  drop column if exists organizer,
  drop column if exists banner_path,
  drop column if exists capacity,
  drop column if exists registration_enabled,
  drop column if exists registration_deadline;

commit;
