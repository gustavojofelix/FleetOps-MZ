-- Public demonstration and company registration.
--
-- Demonstration: a visitor gets a private sandbox, never a shared account. The application signs
-- them in anonymously (Supabase Auth, "Allow anonymous sign-ins") and start_demo() creates a
-- company with the demo scenario that only they can see. "Signing in with another role" links
-- their login to another member of the scenario, so every rule of that role really applies.
-- Sandboxes are deleted after 24 hours.
--
-- Registration: register_company() creates the company together with what it told us (fleet size,
-- current tools, why it is changing, the offer it wants and how it prefers to pay). Nothing is
-- charged: there is no payment gateway, the payment method is only a preference.

-- ---------------------------------------------------------------------------------------------
-- Demonstration sandboxes
-- ---------------------------------------------------------------------------------------------
create table private.demo_sandboxes (
  organization_id  uuid primary key references public.organizations (id) on delete cascade,
  user_id          uuid not null unique references auth.users (id) on delete cascade,
  created_at       timestamptz not null default now()
);
create index demo_sandboxes_created_idx on private.demo_sandboxes (created_at);

create or replace function private.is_demo(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.demo_sandboxes s where s.organization_id = p_org);
$$;
revoke all on function private.is_demo(uuid) from public;
grant execute on function private.is_demo(uuid) to authenticated;

create or replace function private.is_anonymous_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select u.is_anonymous from auth.users u where u.id = (select auth.uid())), false);
$$;
revoke all on function private.is_anonymous_user() from public;

-- Links the visitor's login to the member of their sandbox who has that role.
create or replace function public.switch_demo_role(p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid := (select auth.uid());
  v_org    uuid;
  v_member uuid;
begin
  select s.organization_id into v_org from private.demo_sandboxes s where s.user_id = v_user for update;
  if v_org is null then
    raise exception 'no demonstration for this user' using errcode = '42501';
  end if;
  -- Somebody the visitor changed or removed is not found: the role is then unavailable.
  select m.id into v_member
    from public.organization_members m
   where m.organization_id = v_org and m.role = p_role and m.status = 'active'
   order by (m.user_id = v_user) desc nulls last, m.created_at, m.id
   limit 1;
  if v_member is null then
    raise exception 'no active member with the role %', p_role using errcode = 'P0002';
  end if;
  perform set_config('app.skip_audit', 'on', true);
  update public.organization_members m set user_id = null where m.organization_id = v_org and m.user_id = v_user and m.id <> v_member;
  update public.organization_members m set user_id = v_user, last_active_at = now() where m.id = v_member;
  perform set_config('app.skip_audit', 'off', true);
end;
$$;
revoke all on function public.switch_demo_role(text) from public, anon;
grant execute on function public.switch_demo_role(text) to authenticated;

-- Creates the visitor's sandbox (once; a second call only changes the role).
create or replace function public.start_demo(p_role text default 'owner')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org  uuid;
begin
  if v_user is null or not private.is_anonymous_user() then
    raise exception 'the demonstration is for visitors without an account' using errcode = '42501';
  end if;
  -- One at a time per visitor, so that two clicks do not create two companies.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  select s.organization_id into v_org from private.demo_sandboxes s where s.user_id = v_user;
  if v_org is null then
    if (select count(*) from private.demo_sandboxes) >= 300 then
      raise exception 'too many demonstrations at the moment' using errcode = 'FL010';
    end if;
    perform set_config('app.skip_audit', 'on', true);
    insert into public.organizations (display_name, legal_name, tax_id, email, phone, address, city)
    values ('Kuyenda Transportes', 'Kuyenda Transportes e Logística, Lda (fictícia)', '400 812 337', 'operacoes@kuyenda.example',
            '+258 23 300 145', 'Av. das Indústrias, Parcela 214, Munhava', 'Beira')
    returning id into v_org;
    insert into private.demo_sandboxes (organization_id, user_id) values (v_org, v_user);
    insert into public.organization_members (organization_id, user_id, full_name, email, phone, job_title, role, status, last_active_at)
    values (v_org, v_user, 'Helena Tembe', 'helena.tembe@kuyenda.example', '', 'Directora-Geral', 'owner', 'active', now());
    insert into public.subscriptions (organization_id, status, trial_ends_on)
    values (v_org, 'trial', (now() at time zone 'Africa/Maputo')::date + 30);
    perform private.seed_demo_rows();
    perform set_config('app.skip_audit', 'off', true);
  end if;
  perform public.switch_demo_role(p_role);
  return v_org;
end;
$$;
revoke all on function public.start_demo(text) from public, anon;
grant execute on function public.start_demo(text) to authenticated;

-- What a sandbox may not do: anything that leaves it.
--  · members added to it are never real invitations: somebody who registers with that address
--    must not find themselves in a stranger's demonstration;
--  · no files (they would outlive it, and signed links would make it a public file host);
--  · no driver logins.
create or replace function public.claim_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_email text;
  v_count integer;
begin
  if v_user is null then
    return 0;
  end if;
  -- Only confirmed addresses can claim an invitation.
  select lower(email) into v_email from auth.users where id = v_user and email_confirmed_at is not null;
  if v_email is null then
    return 0;
  end if;

  update public.organization_members m
     set user_id = v_user,
         status = 'active',
         full_name = case when m.full_name = '' then coalesce((select raw_user_meta_data ->> 'full_name' from auth.users where id = v_user), '') else m.full_name end,
         last_active_at = now()
   where m.user_id is null
     and m.status = 'invited'
     and lower(m.email) = v_email
     and not private.is_demo(m.organization_id)
     -- Never two memberships of the same user in one organization.
     and not exists (select 1 from public.organization_members o where o.organization_id = m.organization_id and o.user_id = v_user);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function private.can_write_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.is_demo(private.file_org(p_name)) and case split_part(p_name, '/', 2)
    when 'documents' then private.has_role(private.file_org(p_name), array['owner', 'admin', 'fleet_manager'])
    when 'fuel'      then private.has_role(private.file_org(p_name), array['owner', 'admin', 'fleet_manager', 'finance'])
    when 'expenses'  then private.has_role(private.file_org(p_name), array['owner', 'admin', 'fleet_manager', 'finance'])
    when 'company'   then private.has_role(private.file_org(p_name), array['owner', 'admin'])
    else false
  end;
$$;

create or replace function public.driver_access_target(p_driver_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_driver public.drivers;
begin
  select * into v_driver from public.drivers where id = p_driver_id;
  if not found then
    raise exception 'driver % not found', p_driver_id using errcode = 'P0002';
  end if;
  if private.is_demo(v_driver.organization_id) or not private.has_role(v_driver.organization_id, array['owner', 'admin', 'fleet_manager']) then
    raise exception 'only owner, admin or fleet manager can manage driver access' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'driverId', v_driver.id,
    'organizationId', v_driver.organization_id,
    'phone', v_driver.phone,
    'userId', v_driver.user_id,
    'status', v_driver.status
  );
end;
$$;

-- A visitor has a sandbox, not a company: a real company needs an account.
create or replace function private.reject_anonymous_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null
     and exists (select 1 from auth.users u where u.id = new.user_id and u.is_anonymous)
     and not private.is_demo(new.organization_id) then
    raise exception 'an account is needed to register a company' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.reject_anonymous_organization() from public;
create trigger organization_members_reject_anonymous
  before insert or update of user_id on public.organization_members
  for each row execute function private.reject_anonymous_organization();

-- Deletes the sandboxes older than 24 hours and their visitors.
create or replace function private.purge_demos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_orgs  uuid[];
  v_count integer;
begin
  select coalesce(array_agg(s.organization_id), '{}') into v_orgs
    from private.demo_sandboxes s where s.created_at < now() - interval '24 hours';
  perform set_config('app.skip_audit', 'on', true);
  -- These refer to vehicles, drivers and customers with "on delete restrict": they go first.
  delete from public.fuel_records        t where t.organization_id = any (v_orgs);
  delete from public.maintenance_records t where t.organization_id = any (v_orgs);
  delete from public.trips               t where t.organization_id = any (v_orgs);
  delete from public.organizations o where o.id = any (v_orgs);
  get diagnostics v_count = row_count;
  perform set_config('app.skip_audit', 'off', true);
  -- Also the visitors whose sandbox was never created. One still in use keeps its visitor.
  delete from auth.users u
   where u.is_anonymous and u.created_at < now() - interval '24 hours'
     and not exists (select 1 from private.demo_sandboxes s where s.user_id = u.id);
  return v_count;
end;
$$;
revoke all on function private.purge_demos() from public;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fleetops-demo-purge', '20 * * * *', $job$ select private.purge_demos() $job$);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Registration of a company
-- ---------------------------------------------------------------------------------------------
create table public.company_registrations (
  organization_id     uuid primary key references public.organizations (id) on delete cascade,
  contact_phone       text not null default '',
  truck_count         integer not null check (truck_count between 1 and 5000),
  office_users        text not null check (office_users in ('1-2', '3-5', '6-10', '11+')),
  current_tools       text[] not null default '{}'
                        check (current_tools <@ array['paper', 'excel', 'whatsapp', 'gps', 'software', 'none']),
  previous_system     text not null default '' check (length(previous_system) <= 120),
  switch_reasons      text[] not null default '{}'
                        check (switch_reasons <@ array['margin', 'fuel', 'documents', 'manual', 'visibility', 'receipts', 'growth', 'cost']),
  notes               text not null default '' check (length(notes) <= 500),
  offer               text not null check (offer in ('trial', 'pilot', 'founder')),
  payment_method      text check (payment_method in ('mpesa', 'emola', 'card', 'bank_transfer')),  -- a preference: nothing is charged
  application_status  text not null check (application_status in ('none', 'pending', 'accepted', 'declined')),
  created_at          timestamptz not null default now(),
  -- Only the Founding Fleets offers are applied for and paid.
  check ((offer = 'trial') = (application_status = 'none')),
  check (offer <> 'trial' or payment_method is null)
);
alter table public.company_registrations enable row level security;
revoke all on public.company_registrations from anon, authenticated;
grant select on public.company_registrations to authenticated;
create policy company_registrations_select on public.company_registrations
  for select to authenticated using ((select private.has_role(organization_id, array['owner', 'admin'])));

-- Every company starts the 30-day trial, whatever it applied for: the pilot and the founder price
-- are activated by a platform administrator. Calling it again returns the same company.
create or replace function public.register_company(p_registration jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_org   uuid;
  v_offer text := coalesce(p_registration ->> 'offer', 'trial');
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  select m.organization_id into v_org
    from public.organization_members m where m.user_id = v_user and m.status = 'active' order by m.created_at limit 1;
  if v_org is not null then
    return v_org;
  end if;

  v_org := public.create_organization(left(trim(p_registration ->> 'companyName'), 120), left(trim(coalesce(p_registration ->> 'fullName', '')), 120));
  update public.organizations o
     set tax_id = left(trim(coalesce(p_registration ->> 'taxId', '')), 40),
         city   = left(trim(coalesce(p_registration ->> 'city', '')), 80),
         phone  = left(trim(coalesce(p_registration ->> 'phone', '')), 40)
   where o.id = v_org;
  insert into public.company_registrations
    (organization_id, contact_phone, truck_count, office_users, current_tools, previous_system, switch_reasons, notes, offer, payment_method, application_status)
  values (
    v_org,
    left(trim(coalesce(p_registration ->> 'phone', '')), 40),
    (p_registration ->> 'truckCount')::integer,
    p_registration ->> 'officeUsers',
    array(select jsonb_array_elements_text(coalesce(p_registration -> 'currentTools', '[]'::jsonb))),
    trim(coalesce(p_registration ->> 'previousSystem', '')),
    array(select jsonb_array_elements_text(coalesce(p_registration -> 'switchReasons', '[]'::jsonb))),
    trim(coalesce(p_registration ->> 'notes', '')),
    v_offer,
    case when v_offer <> 'trial' then p_registration ->> 'paymentMethod' end,
    case when v_offer = 'trial' then 'none' else 'pending' end
  );
  return v_org;
end;
$$;
revoke all on function public.register_company(jsonb) from public, anon;
grant execute on function public.register_company(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Platform administration: demonstrations are not customers; applications are answered here.
-- ---------------------------------------------------------------------------------------------
create or replace function public.platform_organizations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return coalesce((
    select jsonb_agg(to_jsonb(c) order by c.created_at desc)
      from (
        select o.id, o.display_name, o.created_at,
               coalesce(owner.full_name, '') as owner_name,
               coalesce(owner.email, '') as owner_email,
               (select count(*) from public.organization_members m where m.organization_id = o.id and m.status = 'active') as members,
               (select count(*) from public.vehicles v where v.organization_id = o.id and v.status <> 'inactive') as vehicles_used,
               coalesce(private.subscription_state(o.id), 'active') as status,
               s.status as stored_status, s.plan_code, p.name as plan_name, p.vehicle_limit,
               s.trial_ends_on, s.current_period_end, coalesce(s.notes, '') as notes,
               (select max(sp.paid_on) from public.subscription_payments sp where sp.organization_id = o.id) as last_payment_on,
               (select to_jsonb(r) from public.company_registrations r where r.organization_id = o.id) as registration
          from public.organizations o
          left join public.subscriptions s on s.organization_id = o.id
          left join public.plans p on p.code = s.plan_code
          left join lateral (
            select m.full_name, m.email from public.organization_members m
             where m.organization_id = o.id and m.role = 'owner' order by m.created_at limit 1
          ) owner on true
         where not private.is_demo(o.id)
      ) c
  ), '[]'::jsonb);
end;
$$;

create or replace function public.platform_set_application(p_org uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if p_status not in ('pending', 'accepted', 'declined') then
    raise exception 'unknown application status %', p_status using errcode = '22023';
  end if;
  update public.company_registrations r set application_status = p_status where r.organization_id = p_org and r.offer <> 'trial';
  if not found then
    raise exception 'this company has no application' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function public.platform_set_application(uuid, text) from public, anon;
grant execute on function public.platform_set_application(uuid, text) to authenticated;
