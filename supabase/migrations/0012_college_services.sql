-- Migration 0012: Complete College Services Schema, RLS, Atomic RPCs, Triggers & Private Storage
-- CampusGenie Assistance
--
-- Security & Architecture invariants:
-- 1. Reuses existing `public.events` (expanded safely with nullable/default columns) — no duplicate events table.
-- 2. RLS enabled on EVERY table; explicit `REVOKE ALL FROM public, anon`.
-- 3. `BEFORE INSERT/UPDATE` privilege triggers NEVER use `current_user` (always check JWT claim / `auth.role()` / `is_admin`).
-- 4. Internal admin complaint notes live in a separate admin-only table (`complaint_admin_notes`)
--    so students can never read internal notes via REST.
-- 5. Event registration capacity & duplicate check run atomically inside `register_for_event()` with row locking.
-- 6. Storage buckets (`service-public-assets`, `service-private-docs`) are strictly private (signed URLs only).

begin;

set local lock_timeout = '3s';
set local statement_timeout = '45s';

-- Helper predicate for trusted trigger contexts (never relies on current_user)
create or replace function public.is_trusted_actor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (
    coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '') = 'service_role'
    or (
      coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '') = ''
      and session_user in ('postgres', 'supabase_admin')
    )
    or public.is_admin(auth.uid())
  );
$$;

revoke all on function public.is_trusted_actor() from public, anon;
grant execute on function public.is_trusted_actor() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. SERVICE 1: Notice Board (`notices` + `notice_reads`)
-- ---------------------------------------------------------------------------
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 200),
  content text not null check (char_length(trim(content)) >= 1),
  category text not null default 'General'
    check (category in ('General', 'Examination', 'Academic', 'Departmental', 'Events', 'Placement', 'Administrative')),
  department_target text not null default 'All',
  is_pinned boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'published', 'unpublished')),
  publish_at timestamptz not null default now(),
  expires_at timestamptz,
  attachment_path text,
  attachment_name text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notices_valid_dates check (expires_at is null or expires_at >= publish_at)
);

create index if not exists idx_notices_status_publish on public.notices (status, is_pinned desc, publish_at desc);
create index if not exists idx_notices_category on public.notices (category);

drop trigger if exists trg_notices_updated_at on public.notices;
create trigger trg_notices_updated_at before update on public.notices
  for each row execute function public.set_updated_at();

alter table public.notices enable row level security;
revoke all on table public.notices from public, anon;
grant select, insert, update, delete on table public.notices to authenticated;

drop policy if exists "notices_select_published_or_admin" on public.notices;
create policy "notices_select_published_or_admin"
  on public.notices for select to authenticated
  using (
    public.is_admin(auth.uid())
    or (
      status = 'published'
      and publish_at <= now()
      and (expires_at is null or expires_at > now())
    )
  );

drop policy if exists "notices_admin_write" on public.notices;
create policy "notices_admin_write"
  on public.notices for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create table if not exists public.notice_reads (
  notice_id uuid not null references public.notices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);

alter table public.notice_reads enable row level security;
revoke all on table public.notice_reads from public, anon;
grant select, insert, delete on table public.notice_reads to authenticated;

drop policy if exists "notice_reads_owner_all" on public.notice_reads;
create policy "notice_reads_owner_all"
  on public.notice_reads for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 2. SERVICE 2: Academic Calendar (`academic_events`)
-- ---------------------------------------------------------------------------
create table if not exists public.academic_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 180),
  description text not null default '',
  category text not null default 'Academic'
    check (category in ('Semester', 'Examination', 'Holiday', 'Assignment Deadline', 'Registration Deadline', 'College Event', 'Academic')),
  department text not null default 'All',
  start_at timestamptz not null,
  end_at timestamptz not null,
  attachment_path text,
  attachment_name text,
  status text not null default 'draft' check (status in ('draft', 'published', 'unpublished')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_events_valid_range check (end_at >= start_at)
);

create index if not exists idx_academic_events_start on public.academic_events (start_at asc);
create index if not exists idx_academic_events_cat_dept on public.academic_events (category, department);

drop trigger if exists trg_academic_events_updated_at on public.academic_events;
create trigger trg_academic_events_updated_at before update on public.academic_events
  for each row execute function public.set_updated_at();

alter table public.academic_events enable row level security;
revoke all on table public.academic_events from public, anon;
grant select, insert, update, delete on table public.academic_events to authenticated;

drop policy if exists "academic_events_select_published_or_admin" on public.academic_events;
create policy "academic_events_select_published_or_admin"
  on public.academic_events for select to authenticated
  using (status = 'published' or public.is_admin(auth.uid()));

drop policy if exists "academic_events_admin_write" on public.academic_events;
create policy "academic_events_admin_write"
  on public.academic_events for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. SERVICE 3: Certificate Requests (`certificate_requests` + history)
-- ---------------------------------------------------------------------------
create table if not exists public.certificate_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  student_name text not null check (char_length(trim(student_name)) between 1 and 140),
  student_id_number text not null check (char_length(trim(student_id_number)) between 1 and 60),
  department text not null check (char_length(trim(department)) between 1 and 100),
  course_semester text not null check (char_length(trim(course_semester)) between 1 and 80),
  certificate_type text not null
    check (certificate_type in ('Bonafide Certificate', 'Transfer Certificate', 'Character Certificate', 'Study Certificate', 'Course Completion Certificate', 'Other')),
  purpose text not null check (char_length(trim(purpose)) between 3 and 500),
  additional_info text not null default '',
  supporting_doc_path text,
  supporting_doc_name text,
  status text not null default 'Submitted'
    check (status in ('Submitted', 'Under Review', 'Processing', 'Approved', 'Rejected', 'Ready for Collection', 'Completed')),
  rejection_reason text,
  admin_remarks text,
  issued_file_path text,
  issued_file_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_certificate_requests_user on public.certificate_requests (user_id, created_at desc);
create index if not exists idx_certificate_requests_status on public.certificate_requests (status, created_at desc);

drop trigger if exists trg_certificate_requests_updated_at on public.certificate_requests;
create trigger trg_certificate_requests_updated_at before update on public.certificate_requests
  for each row execute function public.set_updated_at();

create or replace function public.protect_certificate_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_trusted_actor() then
    if tg_op = 'INSERT' then
      if new.user_id <> auth.uid() then
        raise exception 'Forbidden: cannot create a request for another user.';
      end if;
      if new.status <> 'Submitted' or new.issued_file_path is not null or new.rejection_reason is not null then
        raise exception 'Forbidden: students cannot set approval or issued document fields.';
      end if;
    elsif tg_op = 'UPDATE' then
      raise exception 'Forbidden: only administrators can update certificate request status or remarks.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_certificate_privileged_fields on public.certificate_requests;
create trigger trg_protect_certificate_privileged_fields
  before insert or update on public.certificate_requests
  for each row execute function public.protect_certificate_privileged_fields();

alter table public.certificate_requests enable row level security;
revoke all on table public.certificate_requests from public, anon;
grant select, insert, update, delete on table public.certificate_requests to authenticated;

drop policy if exists "cert_req_select_own_or_admin" on public.certificate_requests;
create policy "cert_req_select_own_or_admin"
  on public.certificate_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "cert_req_insert_own" on public.certificate_requests;
create policy "cert_req_insert_own"
  on public.certificate_requests for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "cert_req_admin_update" on public.certificate_requests;
create policy "cert_req_admin_update"
  on public.certificate_requests for update to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "cert_req_admin_delete" on public.certificate_requests;
create policy "cert_req_admin_delete"
  on public.certificate_requests for delete to authenticated
  using (public.is_admin(auth.uid()));

create table if not exists public.certificate_request_history (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.certificate_requests(id) on delete cascade,
  status text not null,
  note text not null default '',
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_cert_history_request on public.certificate_request_history (request_id, created_at desc);

alter table public.certificate_request_history enable row level security;
revoke all on table public.certificate_request_history from public, anon;
grant select on table public.certificate_request_history to authenticated;

drop policy if exists "cert_history_select_own_or_admin" on public.certificate_request_history;
create policy "cert_history_select_own_or_admin"
  on public.certificate_request_history for select to authenticated
  using (
    public.is_admin(auth.uid())
    or exists (
      select 1 from public.certificate_requests r
      where r.id = request_id and r.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 4. SERVICE 4: Complaint Management (`complaints`, `complaint_admin_notes`, history)
-- ---------------------------------------------------------------------------
create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  category text not null
    check (category in ('Infrastructure', 'Hostel', 'Transportation', 'Academics', 'Faculty', 'Library', 'IT Services', 'Other')),
  priority text not null default 'Medium' check (priority in ('Low', 'Medium', 'High', 'Urgent')),
  description text not null check (char_length(trim(description)) >= 5),
  student_followup text not null default '',
  attachment_path text,
  attachment_name text,
  status text not null default 'Submitted'
    check (status in ('Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Closed', 'Rejected')),
  assigned_department text,
  admin_response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_complaints_user on public.complaints (user_id, created_at desc);
create index if not exists idx_complaints_status_cat on public.complaints (status, category, priority);

drop trigger if exists trg_complaints_updated_at on public.complaints;
create trigger trg_complaints_updated_at before update on public.complaints
  for each row execute function public.set_updated_at();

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
      if new.status <> 'Submitted' or new.admin_response is not null or new.assigned_department is not null then
        raise exception 'Forbidden: students cannot set admin complaint fields.';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.user_id <> old.user_id
         or new.status is distinct from old.status
         or new.admin_response is distinct from old.admin_response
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

drop trigger if exists trg_protect_complaint_privileged_fields on public.complaints;
create trigger trg_protect_complaint_privileged_fields
  before insert or update on public.complaints
  for each row execute function public.protect_complaint_privileged_fields();

alter table public.complaints enable row level security;
revoke all on table public.complaints from public, anon;
grant select, insert, update, delete on table public.complaints to authenticated;

drop policy if exists "complaints_select_own_or_admin" on public.complaints;
create policy "complaints_select_own_or_admin"
  on public.complaints for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "complaints_insert_own" on public.complaints;
create policy "complaints_insert_own"
  on public.complaints for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "complaints_update_own_or_admin" on public.complaints;
create policy "complaints_update_own_or_admin"
  on public.complaints for update to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()))
  with check (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "complaints_delete_admin" on public.complaints;
create policy "complaints_delete_admin"
  on public.complaints for delete to authenticated
  using (public.is_admin(auth.uid()));

-- Separate admin-only internal notes table so students can NEVER read internal staff notes
create table if not exists public.complaint_admin_notes (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  note text not null check (char_length(trim(note)) >= 1),
  created_at timestamptz not null default now()
);

alter table public.complaint_admin_notes enable row level security;
revoke all on table public.complaint_admin_notes from public, anon;
grant select, insert, update, delete on table public.complaint_admin_notes to authenticated;

drop policy if exists "complaint_admin_notes_admin_only" on public.complaint_admin_notes;
create policy "complaint_admin_notes_admin_only"
  on public.complaint_admin_notes for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. SERVICE 5: Faculty Directory (`faculty_directory`)
-- ---------------------------------------------------------------------------
create table if not exists public.faculty_directory (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(trim(full_name)) between 1 and 140),
  designation text not null check (char_length(trim(designation)) between 1 and 120),
  department text not null check (char_length(trim(department)) between 1 and 120),
  qualification text not null default '',
  specialization text not null default '',
  official_email text not null default '',
  office_location text not null default '',
  consultation_hours text not null default '',
  photo_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_faculty_dept_active on public.faculty_directory (department, is_active);

drop trigger if exists trg_faculty_updated_at on public.faculty_directory;
create trigger trg_faculty_updated_at before update on public.faculty_directory
  for each row execute function public.set_updated_at();

alter table public.faculty_directory enable row level security;
revoke all on table public.faculty_directory from public, anon;
grant select, insert, update, delete on table public.faculty_directory to authenticated;

drop policy if exists "faculty_select_active_or_admin" on public.faculty_directory;
create policy "faculty_select_active_or_admin"
  on public.faculty_directory for select to authenticated
  using (is_active or public.is_admin(auth.uid()));

drop policy if exists "faculty_admin_write" on public.faculty_directory;
create policy "faculty_admin_write"
  on public.faculty_directory for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. SERVICE 6: Lost & Found (`lost_found_items` + `lost_found_claims`)
-- ---------------------------------------------------------------------------
create table if not exists public.lost_found_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('lost', 'found')),
  item_name text not null check (char_length(trim(item_name)) between 1 and 140),
  category text not null default 'Other'
    check (category in ('Electronics', 'Books & Notes', 'ID / Cards', 'Keys', 'Clothing', 'Bags', 'Accessories', 'Other')),
  description text not null check (char_length(trim(description)) >= 5),
  approx_date date not null,
  location text not null check (char_length(trim(location)) between 1 and 180),
  photo_path text,
  status text not null default 'Pending Approval'
    check (status in ('Pending Approval', 'Published', 'Claim Requested', 'Under Verification', 'Returned', 'Closed')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_lost_found_status_type on public.lost_found_items (status, item_type, created_at desc);

drop trigger if exists trg_lost_found_updated_at on public.lost_found_items;
create trigger trg_lost_found_updated_at before update on public.lost_found_items
  for each row execute function public.set_updated_at();

create or replace function public.protect_lost_found_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_trusted_actor() then
    if tg_op = 'INSERT' then
      if new.user_id <> auth.uid() then
        raise exception 'Forbidden: cannot submit on behalf of another user.';
      end if;
      if new.status <> 'Pending Approval' then
        raise exception 'Forbidden: submissions require admin approval.';
      end if;
    elsif tg_op = 'UPDATE' then
      raise exception 'Forbidden: only admins can moderate or update lost & found items.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_lost_found_fields on public.lost_found_items;
create trigger trg_protect_lost_found_fields
  before insert or update on public.lost_found_items
  for each row execute function public.protect_lost_found_fields();

alter table public.lost_found_items enable row level security;
revoke all on table public.lost_found_items from public, anon;
grant select, insert, update, delete on table public.lost_found_items to authenticated;

drop policy if exists "lost_found_select_visible" on public.lost_found_items;
create policy "lost_found_select_visible"
  on public.lost_found_items for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin(auth.uid())
    or status in ('Published', 'Claim Requested', 'Under Verification', 'Returned')
  );

drop policy if exists "lost_found_insert_own" on public.lost_found_items;
create policy "lost_found_insert_own"
  on public.lost_found_items for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "lost_found_admin_update" on public.lost_found_items;
create policy "lost_found_admin_update"
  on public.lost_found_items for update to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "lost_found_admin_delete" on public.lost_found_items;
create policy "lost_found_admin_delete"
  on public.lost_found_items for delete to authenticated
  using (public.is_admin(auth.uid()));

create table if not exists public.lost_found_claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.lost_found_items(id) on delete cascade,
  claimant_id uuid not null references auth.users(id) on delete cascade,
  proof_description text not null check (char_length(trim(proof_description)) >= 5),
  status text not null default 'Pending' check (status in ('Pending', 'Verified', 'Rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (item_id, claimant_id)
);

alter table public.lost_found_claims enable row level security;
revoke all on table public.lost_found_claims from public, anon;
grant select, insert, update, delete on table public.lost_found_claims to authenticated;

drop policy if exists "lf_claims_select_own_or_admin" on public.lost_found_claims;
create policy "lf_claims_select_own_or_admin"
  on public.lost_found_claims for select to authenticated
  using (claimant_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "lf_claims_insert_own" on public.lost_found_claims;
create policy "lf_claims_insert_own"
  on public.lost_found_claims for insert to authenticated
  with check (claimant_id = auth.uid() and status = 'Pending');

drop policy if exists "lf_claims_admin_update" on public.lost_found_claims;
create policy "lf_claims_admin_update"
  on public.lost_found_claims for update to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- 7. SERVICE 7: Expand Existing `events` + Add `event_registrations` + Atomic RPC
-- ---------------------------------------------------------------------------
alter table public.events
  add column if not exists organizer text not null default '',
  add column if not exists banner_path text,
  add column if not exists capacity integer check (capacity is null or capacity > 0),
  add column if not exists registration_enabled boolean not null default false,
  add column if not exists registration_deadline timestamptz;

create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  student_name text not null default '',
  status text not null default 'registered' check (status in ('registered', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists idx_event_reg_event on public.event_registrations (event_id, status);

alter table public.event_registrations enable row level security;
revoke all on table public.event_registrations from public, anon;
grant select, insert, update, delete on table public.event_registrations to authenticated;

drop policy if exists "event_reg_select_own_or_admin" on public.event_registrations;
create policy "event_reg_select_own_or_admin"
  on public.event_registrations for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "event_reg_delete_own_or_admin" on public.event_registrations;
create policy "event_reg_delete_own_or_admin"
  on public.event_registrations for delete to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

-- Atomic registration RPC enforcing deadline, duplicate prevention, and capacity limit
create or replace function public.register_for_event(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _ev record;
  _count integer;
  _name text;
begin
  if _uid is null then
    raise exception 'Authentication required.';
  end if;

  select * into _ev from public.events where id = p_event_id for update;
  if not found or _ev.status <> 'published' then
    raise exception 'Event is not available for registration.';
  end if;
  if not coalesce(_ev.registration_enabled, false) then
    raise exception 'Registration is currently disabled for this event.';
  end if;
  if _ev.registration_deadline is not null and _ev.registration_deadline < now() then
    raise exception 'Registration deadline has passed.';
  end if;
  if exists (
    select 1 from public.event_registrations
    where event_id = p_event_id and user_id = _uid and status = 'registered'
  ) then
    raise exception 'You are already registered for this event.';
  end if;

  select count(*)::integer into _count
  from public.event_registrations
  where event_id = p_event_id and status = 'registered';

  if _ev.capacity is not null and _count >= _ev.capacity then
    raise exception 'This event has reached full capacity.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Student')
  into _name from public.profiles where id = _uid;

  insert into public.event_registrations (event_id, user_id, student_name, status)
  values (p_event_id, _uid, coalesce(_name, 'Student'), 'registered')
  on conflict (event_id, user_id)
  do update set status = 'registered', student_name = excluded.student_name, created_at = now();

  return jsonb_build_object('registered', true, 'event_id', p_event_id, 'count', _count + 1);
end;
$$;

revoke all on function public.register_for_event(uuid) from public, anon;
grant execute on function public.register_for_event(uuid) to authenticated;

-- Public aggregate registration counts per event (NO participant identities exposed!)
create or replace function public.get_event_registration_counts()
returns table (event_id uuid, registered_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select er.event_id, count(*)::bigint as registered_count
  from public.event_registrations er
  where er.status = 'registered'
  group by er.event_id;
$$;

revoke all on function public.get_event_registration_counts() from public, anon;
grant execute on function public.get_event_registration_counts() to authenticated;

-- ---------------------------------------------------------------------------
-- 8. SERVICE 8: Transport Information (`transport_routes` + `transport_stops`)
-- ---------------------------------------------------------------------------
create table if not exists public.transport_routes (
  id uuid primary key default gen_random_uuid(),
  route_number text not null unique check (char_length(trim(route_number)) between 1 and 40),
  route_name text not null check (char_length(trim(route_name)) between 1 and 140),
  area text not null default '',
  pickup_location text not null default '',
  drop_location text not null default '',
  bus_info text not null default '',
  schedule_note text not null default '',
  announcement text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_transport_routes_updated_at on public.transport_routes;
create trigger trg_transport_routes_updated_at before update on public.transport_routes
  for each row execute function public.set_updated_at();

alter table public.transport_routes enable row level security;
revoke all on table public.transport_routes from public, anon;
grant select, insert, update, delete on table public.transport_routes to authenticated;

drop policy if exists "transport_routes_select" on public.transport_routes;
create policy "transport_routes_select"
  on public.transport_routes for select to authenticated
  using (is_active or public.is_admin(auth.uid()));

drop policy if exists "transport_routes_admin_write" on public.transport_routes;
create policy "transport_routes_admin_write"
  on public.transport_routes for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create table if not exists public.transport_stops (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.transport_routes(id) on delete cascade,
  stop_name text not null check (char_length(trim(stop_name)) between 1 and 140),
  stop_time text not null default '',
  stop_order integer not null check (stop_order >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_transport_stops_route on public.transport_stops (route_id, stop_order asc);

alter table public.transport_stops enable row level security;
revoke all on table public.transport_stops from public, anon;
grant select, insert, update, delete on table public.transport_stops to authenticated;

drop policy if exists "transport_stops_select" on public.transport_stops;
create policy "transport_stops_select"
  on public.transport_stops for select to authenticated
  using (
    public.is_admin(auth.uid())
    or exists (
      select 1 from public.transport_routes r
      where r.id = route_id and r.is_active
    )
  );

drop policy if exists "transport_stops_admin_write" on public.transport_stops;
create policy "transport_stops_admin_write"
  on public.transport_stops for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- 9. SERVICE 9: Library Services (`library_books`, `book_reservations`, `library_info`)
-- ---------------------------------------------------------------------------
create table if not exists public.library_books (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 200),
  author text not null check (char_length(trim(author)) between 1 and 180),
  isbn text not null default '',
  subject text not null default '',
  category text not null default 'General',
  total_copies integer not null default 1 check (total_copies >= 0),
  available_copies integer not null default 1 check (available_copies >= 0),
  shelf_location text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint library_books_copies_check check (available_copies <= total_copies)
);

create index if not exists idx_library_books_title on public.library_books (title);
create index if not exists idx_library_books_subject on public.library_books (subject, category);

drop trigger if exists trg_library_books_updated_at on public.library_books;
create trigger trg_library_books_updated_at before update on public.library_books
  for each row execute function public.set_updated_at();

alter table public.library_books enable row level security;
revoke all on table public.library_books from public, anon;
grant select, insert, update, delete on table public.library_books to authenticated;

drop policy if exists "library_books_select" on public.library_books;
create policy "library_books_select"
  on public.library_books for select to authenticated
  using (true);

drop policy if exists "library_books_admin_write" on public.library_books;
create policy "library_books_admin_write"
  on public.library_books for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create table if not exists public.book_reservations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.library_books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'Requested'
    check (status in ('Requested', 'Approved', 'Issued', 'Returned', 'Cancelled', 'Rejected')),
  due_date date,
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_book_reservations_user on public.book_reservations (user_id, created_at desc);

drop trigger if exists trg_book_reservations_updated_at on public.book_reservations;
create trigger trg_book_reservations_updated_at before update on public.book_reservations
  for each row execute function public.set_updated_at();

alter table public.book_reservations enable row level security;
revoke all on table public.book_reservations from public, anon;
grant select, insert, update, delete on table public.book_reservations to authenticated;

drop policy if exists "book_res_select_own_or_admin" on public.book_reservations;
create policy "book_res_select_own_or_admin"
  on public.book_reservations for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "book_res_insert_own" on public.book_reservations;
create policy "book_res_insert_own"
  on public.book_reservations for insert to authenticated
  with check (user_id = auth.uid() and status = 'Requested');

drop policy if exists "book_res_admin_update" on public.book_reservations;
create policy "book_res_admin_update"
  on public.book_reservations for update to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

drop policy if exists "book_res_delete_own_or_admin" on public.book_reservations;
create policy "book_res_delete_own_or_admin"
  on public.book_reservations for delete to authenticated
  using ((user_id = auth.uid() and status = 'Requested') or public.is_admin(auth.uid()));

create table if not exists public.library_info (
  id integer primary key default 1 check (id = 1),
  timings text not null default '',
  rules text not null default '',
  announcement text not null default '',
  guideline_path text,
  guideline_name text,
  updated_at timestamptz not null default now()
);

alter table public.library_info enable row level security;
revoke all on table public.library_info from public, anon;
grant select, insert, update on table public.library_info to authenticated;

drop policy if exists "library_info_select" on public.library_info;
create policy "library_info_select"
  on public.library_info for select to authenticated
  using (true);

drop policy if exists "library_info_admin_write" on public.library_info;
create policy "library_info_admin_write"
  on public.library_info for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- 10. SERVICE 10: Placement & Internship (`placement_opportunities`, `placement_applications`)
-- ---------------------------------------------------------------------------
create table if not exists public.placement_opportunities (
  id uuid primary key default gen_random_uuid(),
  opportunity_type text not null check (opportunity_type in ('placement', 'internship')),
  company_name text not null check (char_length(trim(company_name)) between 1 and 160),
  role_title text not null check (char_length(trim(role_title)) between 1 and 160),
  description text not null check (char_length(trim(description)) >= 5),
  eligibility text not null default '',
  required_skills text not null default '',
  compensation text not null default '',
  deadline timestamptz,
  jd_file_path text,
  jd_file_name text,
  applications_enabled boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_placements_status_type on public.placement_opportunities (status, opportunity_type, deadline asc);

drop trigger if exists trg_placements_updated_at on public.placement_opportunities;
create trigger trg_placements_updated_at before update on public.placement_opportunities
  for each row execute function public.set_updated_at();

alter table public.placement_opportunities enable row level security;
revoke all on table public.placement_opportunities from public, anon;
grant select, insert, update, delete on table public.placement_opportunities to authenticated;

drop policy if exists "placements_select_visible" on public.placement_opportunities;
create policy "placements_select_visible"
  on public.placement_opportunities for select to authenticated
  using (status in ('published', 'closed') or public.is_admin(auth.uid()));

drop policy if exists "placements_admin_write" on public.placement_opportunities;
create policy "placements_admin_write"
  on public.placement_opportunities for all to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

create table if not exists public.placement_applications (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.placement_opportunities(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  student_name text not null check (char_length(trim(student_name)) between 1 and 140),
  student_email text not null default '',
  department text not null default '',
  cover_note text not null default '',
  resume_path text,
  resume_name text,
  status text not null default 'Applied'
    check (status in ('Applied', 'Under Review', 'Shortlisted', 'Interview Scheduled', 'Selected', 'Rejected')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (opportunity_id, user_id)
);

create index if not exists idx_placement_apps_opp on public.placement_applications (opportunity_id, status);
create index if not exists idx_placement_apps_user on public.placement_applications (user_id, created_at desc);

drop trigger if exists trg_placement_apps_updated_at on public.placement_applications;
create trigger trg_placement_apps_updated_at before update on public.placement_applications
  for each row execute function public.set_updated_at();

create or replace function public.protect_placement_app_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_trusted_actor() then
    if tg_op = 'INSERT' then
      if new.user_id <> auth.uid() then
        raise exception 'Forbidden: cannot apply on behalf of another user.';
      end if;
      if new.status <> 'Applied' then
        raise exception 'Forbidden: initial application status must be Applied.';
      end if;
    elsif tg_op = 'UPDATE' then
      raise exception 'Forbidden: only placement admins can update application status.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_placement_app_fields on public.placement_applications;
create trigger trg_protect_placement_app_fields
  before insert or update on public.placement_applications
  for each row execute function public.protect_placement_app_fields();

alter table public.placement_applications enable row level security;
revoke all on table public.placement_applications from public, anon;
grant select, insert, update, delete on table public.placement_applications to authenticated;

drop policy if exists "placement_apps_select_own_or_admin" on public.placement_applications;
create policy "placement_apps_select_own_or_admin"
  on public.placement_applications for select to authenticated
  using (user_id = auth.uid() or public.is_admin(auth.uid()));

drop policy if exists "placement_apps_insert_own" on public.placement_applications;
create policy "placement_apps_insert_own"
  on public.placement_applications for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "placement_apps_admin_update" on public.placement_applications;
create policy "placement_apps_admin_update"
  on public.placement_applications for update to authenticated
  using (public.is_admin(auth.uid()))
  with check (public.is_admin(auth.uid()));

-- ---------------------------------------------------------------------------
-- 11. In-App Notifications (`notifications`) + Automatic Status Triggers
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  message text not null check (char_length(trim(message)) between 1 and 600),
  category text not null default 'service',
  link_path text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read, created_at desc);

alter table public.notifications enable row level security;
revoke all on table public.notifications from public, anon;
grant select, update, delete on table public.notifications to authenticated;

drop policy if exists "notifications_owner_select" on public.notifications;
create policy "notifications_owner_select"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications_owner_update" on public.notifications;
create policy "notifications_owner_update"
  on public.notifications for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "notifications_owner_delete" on public.notifications;
create policy "notifications_owner_delete"
  on public.notifications for delete to authenticated
  using (user_id = auth.uid());

create or replace function public.notify_service_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'certificate_requests' and new.status is distinct from old.status then
    insert into public.certificate_request_history (request_id, status, note, changed_by)
    values (new.id, new.status, coalesce(new.rejection_reason, new.admin_remarks, ''), auth.uid());

    insert into public.notifications (user_id, title, message, category, link_path)
    values (
      new.user_id,
      'Certificate request updated',
      format('Your %s request is now "%s".', new.certificate_type, new.status),
      'certificate',
      '/college-services/certificate-requests'
    );
  elsif tg_table_name = 'complaints' and (new.status is distinct from old.status or new.admin_response is distinct from old.admin_response) then
    insert into public.notifications (user_id, title, message, category, link_path)
    values (
      new.user_id,
      'Complaint status updated',
      format('Your complaint "%s" is now "%s".', left(new.title, 60), new.status),
      'complaint',
      '/college-services/complaints'
    );
  elsif tg_table_name = 'placement_applications' and new.status is distinct from old.status then
    insert into public.notifications (user_id, title, message, category, link_path)
    values (
      new.user_id,
      'Placement application updated',
      format('Your application status is now "%s".', new.status),
      'placement',
      '/college-services/placements'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_cert_status on public.certificate_requests;
create trigger trg_notify_cert_status after update on public.certificate_requests
  for each row execute function public.notify_service_status_change();

drop trigger if exists trg_notify_complaint_status on public.complaints;
create trigger trg_notify_complaint_status after update on public.complaints
  for each row execute function public.notify_service_status_change();

drop trigger if exists trg_notify_placement_status on public.placement_applications;
create trigger trg_notify_placement_status after update on public.placement_applications
  for each row execute function public.notify_service_status_change();

-- ---------------------------------------------------------------------------
-- 12. Private Storage Buckets for College Services
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'service-public-assets',
    'service-public-assets',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'service-private-docs',
    'service-private-docs',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png']
  )
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "svc_public_assets_select_auth" on storage.objects;
create policy "svc_public_assets_select_auth"
  on storage.objects for select to authenticated
  using (bucket_id = 'service-public-assets');

drop policy if exists "svc_public_assets_insert_auth" on storage.objects;
create policy "svc_public_assets_insert_auth"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'service-public-assets'
    and (
      public.is_admin(auth.uid())
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "svc_public_assets_delete_admin_or_own" on storage.objects;
create policy "svc_public_assets_delete_admin_or_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'service-public-assets'
    and (
      public.is_admin(auth.uid())
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "svc_private_docs_select_own_or_admin" on storage.objects;
create policy "svc_private_docs_select_own_or_admin"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'service-private-docs'
    and (
      public.is_admin(auth.uid())
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "svc_private_docs_insert_own_or_admin" on storage.objects;
create policy "svc_private_docs_insert_own_or_admin"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'service-private-docs'
    and (
      public.is_admin(auth.uid())
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "svc_private_docs_delete_own_or_admin" on storage.objects;
create policy "svc_private_docs_delete_own_or_admin"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'service-private-docs'
    and (
      public.is_admin(auth.uid())
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

commit;
