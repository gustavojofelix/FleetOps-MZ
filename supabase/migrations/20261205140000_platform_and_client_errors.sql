-- Platform administration and the application's own error log.
--
-- A platform administrator is somebody of the company that runs FleetOps (not a customer). They
-- are named by SQL only (see docs/DEPLOYMENT.md): there is no screen or API to become one.

create table private.platform_admins (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  note      text not null default '',
  added_at  timestamptz not null default now()
);

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function private.require_platform_admin()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'platform administrators only' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.require_platform_admin() from public;
grant execute on function private.require_platform_admin() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Errors raised in the browser. Written through log_client_error() only; read through the
-- platform functions below. The table itself is closed to the API.
-- ---------------------------------------------------------------------------------------------
create table public.client_errors (
  id               bigint generated always as identity primary key,
  occurred_at      timestamptz not null default now(),
  user_id          uuid references auth.users (id) on delete set null,
  organization_id  uuid references public.organizations (id) on delete set null,
  message          text not null,
  stack            text not null default '',
  context          text not null default '',
  url              text not null default '',
  app_version      text not null default '',
  user_agent       text not null default ''
);
create index client_errors_time_idx on public.client_errors (occurred_at desc, id desc);
create index client_errors_user_time_idx on public.client_errors (user_id, occurred_at desc);

alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;

-- Signed-in users only, sizes capped, and at most 20 rows per user per minute: a page stuck in
-- an error loop cannot fill the table.
create or replace function public.log_client_error(
  p_message text,
  p_stack text default '',
  p_context text default '',
  p_url text default '',
  p_app_version text default '',
  p_user_agent text default '',
  p_organization uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null or coalesce(trim(p_message), '') = '' then
    return;
  end if;
  if (select count(*) from public.client_errors e where e.user_id = v_user and e.occurred_at > now() - interval '1 minute') >= 20 then
    return;
  end if;
  insert into public.client_errors (user_id, organization_id, message, stack, context, url, app_version, user_agent)
  values (
    v_user,
    case when p_organization is not null and private.is_member(p_organization) then p_organization end,
    left(p_message, 500),
    left(coalesce(p_stack, ''), 4000),
    left(coalesce(p_context, ''), 200),
    left(coalesce(p_url, ''), 300),
    left(coalesce(p_app_version, ''), 40),
    left(coalesce(p_user_agent, ''), 300)
  );
end;
$$;
revoke all on function public.log_client_error(text, text, text, text, text, text, uuid) from public, anon;
grant execute on function public.log_client_error(text, text, text, text, text, text, uuid) to authenticated;

-- Newest first, with the company and the user behind each error.
create or replace function public.platform_client_errors(p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return jsonb_build_object(
    'total', (select count(*) from public.client_errors),
    'items', coalesce((
      select jsonb_agg(to_jsonb(page) order by page.occurred_at desc, page.id desc)
        from (
          select e.id, e.occurred_at, e.message, e.stack, e.context, e.url, e.app_version, e.user_agent,
                 o.display_name as organization_name, u.email as user_email
            from public.client_errors e
            left join public.organizations o on o.id = e.organization_id
            left join auth.users u on u.id = e.user_id
           order by e.occurred_at desc, e.id desc
           limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)
        ) page
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.platform_client_errors(integer, integer) from public, anon;
grant execute on function public.platform_client_errors(integer, integer) to authenticated;

-- Removes the errors older than the given number of days (0 = all); returns how many.
create or replace function public.platform_clear_client_errors(p_older_than_days integer default 0)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_platform_admin();
  delete from public.client_errors e where e.occurred_at <= now() - make_interval(days => greatest(p_older_than_days, 0));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.platform_clear_client_errors(integer) from public, anon;
grant execute on function public.platform_clear_client_errors(integer) to authenticated;
