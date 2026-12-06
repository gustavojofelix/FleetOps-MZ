-- Audit log: who changed what, and when. One generic trigger writes a row for every insert,
-- update and delete on the business tables, the members, the company settings and the exchange
-- rates. Rows are written only by that trigger; owners and admins read them, nobody edits them.

create table public.audit_log (
  id                 bigint generated always as identity primary key,
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  table_name         text not null,
  record_id          uuid,
  -- What a person would call the record (plate, reference, name…), kept for deleted records.
  record_label       text not null default '',
  action             text not null check (action in ('insert', 'update', 'delete')),
  changed_at         timestamptz not null default now(),
  changed_by         uuid references auth.users (id) on delete set null,
  -- The member behind the change and their name at the time (the member may be removed later).
  changed_by_member  uuid,
  changed_by_name    text not null default '',
  -- update: { column: { "old": …, "new": … } } for the columns that changed; delete: the row.
  changes            jsonb
);

create index audit_log_org_time_idx on public.audit_log (organization_id, changed_at desc, id desc);
create index audit_log_org_table_idx on public.audit_log (organization_id, table_name, changed_at desc);
create index audit_log_org_member_idx on public.audit_log (organization_id, changed_by_member, changed_at desc);

alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

create policy audit_log_select on public.audit_log for select to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin'])));

-- Bulk loads that are not a person's work (the demo scenario) switch the audit off for their
-- transaction with set_config('app.skip_audit', 'on', true).
create or replace function private.audit_skipped()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('app.skip_audit', true), '') = 'on';
$$;

create or replace function private.audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old     jsonb;
  v_new     jsonb;
  v_row     jsonb;
  v_org     uuid;
  v_changes jsonb;
  v_member  uuid;
  v_name    text;
begin
  if private.audit_skipped() then
    return null;
  end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_row := coalesce(v_new, v_old);
  v_org := case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid else (v_row ->> 'organization_id')::uuid end;
  -- Platform rows (no organization) and rows removed together with their organization.
  if v_org is null or not exists (select 1 from public.organizations o where o.id = v_org) then
    return null;
  end if;

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value))
      into v_changes
      from jsonb_each(v_new) n
      join jsonb_each(v_old) o on o.key = n.key
     where n.value is distinct from o.value
       and n.key not in ('updated_at', 'last_active_at');
    if v_changes is null then
      return null;
    end if;
  elsif tg_op = 'DELETE' then
    v_changes := jsonb_strip_nulls(v_old) - 'organization_id';
  end if;

  select m.id, m.full_name into v_member, v_name
    from public.organization_members m
   where m.organization_id = v_org and m.user_id = (select auth.uid())
   limit 1;

  insert into public.audit_log (organization_id, table_name, record_id, record_label, action, changed_by, changed_by_member, changed_by_name, changes)
  values (
    v_org,
    tg_table_name,
    (v_row ->> 'id')::uuid,
    coalesce(
      v_row ->> 'reference', v_row ->> 'work_order_number', v_row ->> 'plate_number', v_row ->> 'display_name',
      v_row ->> 'name', v_row ->> 'full_name', v_row ->> 'title',
      nullif(concat_ws(' ', v_row ->> 'first_name', v_row ->> 'last_name'), ''),
      nullif(concat_ws(' ', v_row ->> 'currency', v_row ->> 'effective_date'), ''),
      ''),
    lower(tg_op),
    (select auth.uid()),
    v_member,
    coalesce(v_name, ''),
    v_changes
  );
  return null;
end;
$$;
revoke all on function private.audit() from public;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'vehicles', 'drivers', 'trailers', 'customers', 'routes', 'trips', 'fuel_records', 'expenses',
    'maintenance_records', 'documents', 'organization_members', 'exchange_rates'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.audit()',
      v_table || '_audit', v_table);
  end loop;
end;
$$;

-- The company itself: only changes to its profile and settings (it is created at sign-up).
create trigger organizations_audit after update on public.organizations
  for each row execute function private.audit();

-- ---------------------------------------------------------------------------------------------
-- History rows always carry the user who really made the change, whatever the client sends.
-- ---------------------------------------------------------------------------------------------
create or replace function private.stamp_author()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not private.audit_skipped() then
    if tg_table_name = 'vehicle_status_changes' then
      new.changed_by := (select auth.uid());
    else
      new.created_by := (select auth.uid());
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_author() from public;

create trigger vehicle_status_changes_author before insert on public.vehicle_status_changes
  for each row execute function private.stamp_author();
create trigger trip_events_author before insert on public.trip_events
  for each row execute function private.stamp_author();

-- ---------------------------------------------------------------------------------------------
-- The demo scenario is not anybody's work: it is loaded without audit rows.
-- ---------------------------------------------------------------------------------------------
alter function public.seed_demo_data() rename to seed_demo_rows;
alter function public.seed_demo_rows() set schema private;

create or replace function public.seed_demo_data()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_total integer;
begin
  perform set_config('app.skip_audit', 'on', true);
  v_total := private.seed_demo_rows();
  perform set_config('app.skip_audit', 'off', true);
  return v_total;
end;
$$;
revoke all on function public.seed_demo_data() from public, anon;
grant execute on function public.seed_demo_data() to authenticated;
