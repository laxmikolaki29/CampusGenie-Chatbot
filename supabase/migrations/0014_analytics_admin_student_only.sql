-- Migration 0014: Update get_admin_usage_analytics for Admin vs Student Only
-- CampusGenie Assistance
--
-- Deployed migration 0009_admin_usage_analytics_rpc.sql was verified live and is NOT modified.
-- This forward-only update:
--   1. Classifies users strictly into TWO roles: `admin` and `student` (no `faculty` bucket).
--   2. Counts `closed_book_chat` alongside `chat` and `image` in chatbot `queries`.
--   3. Preserves all security & privacy invariants: admin-only guard, zero emails/chat text,
--      explicit `REVOKE ALL FROM public, anon`, and zero `current_user`.

begin;

set local lock_timeout = '3s';
set local statement_timeout = '30s';

create or replace function public.get_admin_usage_analytics(
  p_since timestamptz default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  _result jsonb;
begin
  if not public.is_admin(auth.uid()) then
    raise exception 'Forbidden: admin access required.';
  end if;

  with filtered_logs as (
    select
      ul.user_id,
      ul.request_type,
      coalesce(ul.input_tokens, 0)::bigint as input_tokens,
      coalesce(ul.output_tokens, 0)::bigint as output_tokens,
      (ul.created_at at time zone 'UTC')::date as usage_day
    from public.usage_logs ul
    where p_since is null or ul.created_at >= p_since
  ),
  filtered_docs as (
    select
      (d.created_at at time zone 'UTC')::date as upload_day
    from public.documents d
    where not d.is_temporary
      and (p_since is null or d.created_at >= p_since)
  ),
  user_primary_role as (
    select
      ur.user_id,
      case
        when bool_or(ur.role = 'admin') then 'admin'
        else 'student'
      end as role_name
    from public.user_roles ur
    group by ur.user_id
  ),
  daily_logs as (
    select
      fl.usage_day as day,
      count(*)::bigint as requests,
      count(*) filter (where fl.request_type in ('chat', 'closed_book_chat', 'image'))::bigint as queries,
      count(distinct fl.user_id)::bigint as active_users,
      coalesce(sum(fl.input_tokens), 0)::bigint as input_tokens,
      coalesce(sum(fl.output_tokens), 0)::bigint as output_tokens
    from filtered_logs fl
    group by fl.usage_day
  ),
  daily_docs as (
    select
      fd.upload_day as day,
      count(*)::bigint as uploads
    from filtered_docs fd
    group by fd.upload_day
  ),
  daily_merged as (
    select
      coalesce(dl.day, dd.day) as day,
      coalesce(dl.requests, 0)::bigint as requests,
      coalesce(dl.queries, 0)::bigint as queries,
      coalesce(dl.active_users, 0)::bigint as active_users,
      coalesce(dd.uploads, 0)::bigint as uploads,
      coalesce(dl.input_tokens, 0)::bigint as input_tokens,
      coalesce(dl.output_tokens, 0)::bigint as output_tokens
    from daily_logs dl
    full outer join daily_docs dd on dd.day = dl.day
    order by coalesce(dl.day, dd.day) asc
  ),
  role_agg as (
    select
      coalesce(upr.role_name, 'student') as role,
      count(*)::bigint as requests,
      count(*) filter (where fl.request_type in ('chat', 'closed_book_chat', 'image'))::bigint as queries,
      count(distinct fl.user_id)::bigint as active_users,
      coalesce(sum(fl.input_tokens), 0)::bigint as input_tokens,
      coalesce(sum(fl.output_tokens), 0)::bigint as output_tokens
    from filtered_logs fl
    left join user_primary_role upr on upr.user_id = fl.user_id
    group by coalesce(upr.role_name, 'student')
    order by role asc
  ),
  type_agg as (
    select
      fl.request_type,
      count(*)::bigint as count,
      coalesce(sum(fl.input_tokens), 0)::bigint as input_tokens,
      coalesce(sum(fl.output_tokens), 0)::bigint as output_tokens
    from filtered_logs fl
    group by fl.request_type
    order by count(*) desc, fl.request_type asc
  ),
  summary_agg as (
    select
      (select count(*)::bigint from filtered_logs) as total_requests,
      (select count(*)::bigint from filtered_logs where request_type in ('chat', 'closed_book_chat', 'image')) as total_queries,
      (select count(distinct user_id)::bigint from filtered_logs) as active_users,
      (select coalesce(sum(input_tokens), 0)::bigint from filtered_logs) as total_input_tokens,
      (select coalesce(sum(output_tokens), 0)::bigint from filtered_logs) as total_output_tokens,
      (select count(*)::bigint from filtered_docs) as document_uploads
  )
  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'total_requests', s.total_requests,
        'total_queries', s.total_queries,
        'active_users', s.active_users,
        'total_input_tokens', s.total_input_tokens,
        'total_output_tokens', s.total_output_tokens,
        'total_tokens', s.total_input_tokens + s.total_output_tokens,
        'document_uploads', s.document_uploads
      )
      from summary_agg s
    ),
    'daily', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'day', to_char(dm.day, 'YYYY-MM-DD'),
          'requests', dm.requests,
          'queries', dm.queries,
          'active_users', dm.active_users,
          'uploads', dm.uploads,
          'input_tokens', dm.input_tokens,
          'output_tokens', dm.output_tokens
        )
        order by dm.day asc
      )
      from daily_merged dm
    ), '[]'::jsonb),
    'by_role', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'role', ra.role,
          'requests', ra.requests,
          'queries', ra.queries,
          'active_users', ra.active_users,
          'input_tokens', ra.input_tokens,
          'output_tokens', ra.output_tokens,
          'total_tokens', ra.input_tokens + ra.output_tokens
        )
        order by ra.role asc
      )
      from role_agg ra
    ), '[]'::jsonb),
    'by_type', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'request_type', ta.request_type,
          'count', ta.count,
          'input_tokens', ta.input_tokens,
          'output_tokens', ta.output_tokens,
          'total_tokens', ta.input_tokens + ta.output_tokens
        )
        order by ta.count desc, ta.request_type asc
      )
      from type_agg ta
    ), '[]'::jsonb)
  ) into _result;

  return _result;
end;
$$;

revoke all on function public.get_admin_usage_analytics(timestamptz) from public, anon;
grant execute on function public.get_admin_usage_analytics(timestamptz) to authenticated, service_role;

commit;
