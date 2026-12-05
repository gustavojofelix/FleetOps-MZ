-- Plans and subscriptions.
--
-- A company starts with a 30-day trial without limits. A platform administrator activates a plan
-- by hand after a payment (there is no payment gateway). When the trial or the paid period ends,
-- the company keeps reading its data but cannot change it; the plan limits how many vehicles
-- can be in service. Plans and prices are data: they are edited in the platform area.

create table public.plans (
  code                    text primary key check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name                    text not null check (length(trim(name)) > 0),
  vehicle_limit           integer check (vehicle_limit > 0),               -- null = no limit
  monthly_price_amount    numeric(12, 2) check (monthly_price_amount >= 0), -- null = on request
  monthly_price_currency  char(3) not null default 'MZN' check (monthly_price_currency in ('MZN', 'USD', 'ZAR')),
  sort_order              integer not null default 0,
  active                  boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create trigger plans_set_updated_at before update on public.plans
  for each row execute function private.set_updated_at();

alter table public.plans enable row level security;
revoke all on public.plans from anon, authenticated;
grant select on public.plans to authenticated;
create policy plans_select on public.plans for select to authenticated using (true);

-- Provisional plans: limits and prices are to be confirmed and can be changed at any time.
insert into public.plans (code, name, vehicle_limit, sort_order) values
  ('base', 'Base', 10, 1),
  ('professional', 'Profissional', 30, 2),
  ('enterprise', 'Empresa', null, 3);

create table public.subscriptions (
  organization_id     uuid primary key references public.organizations (id) on delete cascade,
  plan_code           text references public.plans (code),   -- null during the trial
  status              text not null default 'trial' check (status in ('trial', 'active', 'expired', 'cancelled')),
  trial_ends_on       date,                                  -- last day of the trial
  current_period_end  date,                                  -- last paid day; null = no end date
  notes               text not null default '',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (status <> 'active' or plan_code is not null)
);
create trigger subscriptions_set_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
create policy subscriptions_select on public.subscriptions
  for select to authenticated using ((select private.is_member(organization_id)));

create table public.subscription_payments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  amount           numeric(12, 2) not null check (amount > 0),
  currency         char(3) not null default 'MZN' check (currency in ('MZN', 'USD', 'ZAR')),
  paid_on          date not null,
  method           text not null default 'bank_transfer' check (method in ('bank_transfer', 'mobile_money', 'cash', 'other')),
  reference        text not null default '',
  period_from      date,
  period_to        date,
  notes            text not null default '',
  recorded_at      timestamptz not null default now(),
  recorded_by      uuid references auth.users (id) on delete set null,
  check (period_from is null or period_to is null or period_to >= period_from)
);
create index subscription_payments_org_idx on public.subscription_payments (organization_id, paid_on desc);

alter table public.subscription_payments enable row level security;
revoke all on public.subscription_payments from anon, authenticated;
grant select on public.subscription_payments to authenticated;
create policy subscription_payments_select on public.subscription_payments
  for select to authenticated using ((select private.has_role(organization_id, array['owner', 'admin', 'finance'])));

-- Every existing company starts a trial today.
insert into public.subscriptions (organization_id, status, trial_ends_on)
select o.id, 'trial', (now() at time zone o.time_zone)::date + 30
  from public.organizations o
on conflict (organization_id) do nothing;

-- ---------------------------------------------------------------------------------------------
-- State of a subscription today (in the company's time zone): the stored status says what was
-- agreed; the dates decide whether it still holds.
-- ---------------------------------------------------------------------------------------------
create or replace function private.subscription_state(p_org uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when s.status in ('expired', 'cancelled') then s.status
           when s.status = 'trial' and s.trial_ends_on is not null and s.trial_ends_on < (now() at time zone o.time_zone)::date then 'expired'
           when s.status = 'active' and s.current_period_end is not null and s.current_period_end < (now() at time zone o.time_zone)::date then 'expired'
           else s.status
         end
    from public.subscriptions s
    join public.organizations o on o.id = s.organization_id
   where s.organization_id = p_org;
$$;
revoke all on function private.subscription_state(uuid) from public;
grant execute on function private.subscription_state(uuid) to authenticated;

-- True while the company may change its data. A company without a subscription row is not
-- blocked: every company gets one when it is created.
create or replace function private.org_writable(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.subscription_state(p_org) in ('trial', 'active'), true);
$$;
revoke all on function private.org_writable(uuid) from public;
grant execute on function private.org_writable(uuid) to authenticated;

-- Read-only is enforced here, not in the screens: restrictive policies are added to the ones
-- each table already has. Company settings, members, notifications and the subscription itself
-- stay outside, so an expired company can still be managed and renewed.
create or replace function private.apply_writable_policies(p_table text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create policy %I on public.%I as restrictive for insert to authenticated with check ((select private.org_writable(organization_id)))',
    p_table || '_writable_insert', p_table);
  execute format(
    'create policy %I on public.%I as restrictive for update to authenticated using ((select private.org_writable(organization_id))) with check ((select private.org_writable(organization_id)))',
    p_table || '_writable_update', p_table);
  execute format(
    'create policy %I on public.%I as restrictive for delete to authenticated using ((select private.org_writable(organization_id)))',
    p_table || '_writable_delete', p_table);
end;
$$;

select private.apply_writable_policies(t)
  from unnest(array[
    'vehicles', 'vehicle_status_changes', 'drivers', 'trailers', 'customers', 'routes', 'trips', 'trip_events',
    'fuel_records', 'expenses', 'maintenance_records', 'documents', 'exchange_rates'
  ]) as t;

-- The demo scenario is loaded by a definer function, which the policies above do not reach.
create or replace function public.seed_demo_data()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_total integer;
begin
  if exists (
    select 1 from public.organization_members m
     where m.user_id = (select auth.uid()) and m.status = 'active' and not private.org_writable(m.organization_id)
  ) then
    raise exception 'the subscription of this company does not allow changes' using errcode = 'FL002';
  end if;
  perform set_config('app.skip_audit', 'on', true);
  v_total := private.seed_demo_rows();
  perform set_config('app.skip_audit', 'off', true);
  return v_total;
end;
$$;
revoke all on function public.seed_demo_data() from public, anon;
grant execute on function public.seed_demo_data() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Vehicle limit of the plan: counts the vehicles in service (every status but inactive).
-- The trial has no limit.
-- ---------------------------------------------------------------------------------------------
create or replace function private.enforce_vehicle_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer;
  v_used  integer;
begin
  if new.status = 'inactive' or (tg_op = 'UPDATE' and old.status <> 'inactive') then
    return new;
  end if;
  -- Locks the subscription so that two vehicles created at once are counted one after the other.
  select p.vehicle_limit into v_limit
    from public.subscriptions s
    join public.plans p on p.code = s.plan_code
   where s.organization_id = new.organization_id and s.status = 'active'
     for update of s;
  if v_limit is null then
    return new;
  end if;
  select count(*) into v_used
    from public.vehicles v
   where v.organization_id = new.organization_id and v.status <> 'inactive' and v.id <> new.id;
  if v_used >= v_limit then
    raise exception 'vehicle limit of the plan reached (%)', v_limit using errcode = 'FL001';
  end if;
  return new;
end;
$$;
create trigger vehicles_enforce_limit before insert or update of status on public.vehicles
  for each row execute function private.enforce_vehicle_limit();

-- ---------------------------------------------------------------------------------------------
-- New companies start their trial.
-- ---------------------------------------------------------------------------------------------
create or replace function public.create_organization(p_display_name text, p_full_name text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_email text;
  v_org   uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select email into v_email from auth.users where id = v_user;

  insert into public.organizations (display_name, legal_name)
  values (p_display_name, p_display_name)
  returning id into v_org;

  insert into public.organization_members (organization_id, user_id, full_name, email, role, status, last_active_at)
  values (v_org, v_user, coalesce(p_full_name, ''), coalesce(v_email, ''), 'owner', 'active', now());

  insert into public.subscriptions (organization_id, status, trial_ends_on)
  select v_org, 'trial', (now() at time zone o.time_zone)::date + 30
    from public.organizations o where o.id = v_org;

  return v_org;
end;
$$;
revoke all on function public.create_organization(text, text) from public, anon;
grant execute on function public.create_organization(text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- What a company sees of its own subscription.
-- ---------------------------------------------------------------------------------------------
create or replace function public.subscription_overview(p_org uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.is_member(p_org) then
    raise exception 'not a member of this organization' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'status', coalesce(private.subscription_state(o.id), 'active'),
           'writable', private.org_writable(o.id),
           'planCode', s.plan_code,
           'planName', p.name,
           'vehicleLimit', case when s.status = 'active' then p.vehicle_limit end,
           'vehiclesUsed', (select count(*) from public.vehicles v where v.organization_id = o.id and v.status <> 'inactive'),
           'monthlyPriceAmount', p.monthly_price_amount,
           'monthlyPriceCurrency', p.monthly_price_currency,
           'trialEndsOn', s.trial_ends_on,
           'currentPeriodEnd', s.current_period_end,
           'today', (now() at time zone o.time_zone)::date
         )
    into v_result
    from public.organizations o
    left join public.subscriptions s on s.organization_id = o.id
    left join public.plans p on p.code = s.plan_code
   where o.id = p_org;
  return v_result;
end;
$$;
revoke all on function public.subscription_overview(uuid) from public, anon;
grant execute on function public.subscription_overview(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Platform administration.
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
               (select max(sp.paid_on) from public.subscription_payments sp where sp.organization_id = o.id) as last_payment_on
          from public.organizations o
          left join public.subscriptions s on s.organization_id = o.id
          left join public.plans p on p.code = s.plan_code
          left join lateral (
            select m.full_name, m.email from public.organization_members m
             where m.organization_id = o.id and m.role = 'owner' order by m.created_at limit 1
          ) owner on true
      ) c
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.platform_organizations() from public, anon;
grant execute on function public.platform_organizations() to authenticated;

create or replace function public.platform_set_subscription(
  p_org uuid,
  p_status text,
  p_plan text default null,
  p_trial_ends_on date default null,
  p_current_period_end date default null,
  p_notes text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  insert into public.subscriptions (organization_id, status, plan_code, trial_ends_on, current_period_end, notes)
  values (p_org, p_status, p_plan, p_trial_ends_on, p_current_period_end, coalesce(p_notes, ''))
  on conflict (organization_id) do update
    set status = excluded.status,
        plan_code = excluded.plan_code,
        trial_ends_on = excluded.trial_ends_on,
        current_period_end = excluded.current_period_end,
        notes = excluded.notes;
end;
$$;
revoke all on function public.platform_set_subscription(uuid, text, text, date, date, text) from public, anon;
grant execute on function public.platform_set_subscription(uuid, text, text, date, date, text) to authenticated;

-- Records a payment received outside the application. With a paid period and a plan already
-- chosen, the subscription becomes active until the end of that period.
create or replace function public.platform_record_payment(
  p_org uuid,
  p_amount numeric,
  p_currency text,
  p_paid_on date,
  p_method text default 'bank_transfer',
  p_reference text default '',
  p_period_from date default null,
  p_period_to date default null,
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_platform_admin();
  insert into public.subscription_payments (organization_id, amount, currency, paid_on, method, reference, period_from, period_to, notes, recorded_by)
  values (p_org, p_amount, p_currency, p_paid_on, p_method, coalesce(p_reference, ''), p_period_from, p_period_to, coalesce(p_notes, ''), (select auth.uid()))
  returning id into v_id;
  if p_period_to is not null then
    update public.subscriptions s
       set status = 'active',
           current_period_end = greatest(coalesce(s.current_period_end, p_period_to), p_period_to)
     where s.organization_id = p_org and s.plan_code is not null;
  end if;
  return v_id;
end;
$$;
revoke all on function public.platform_record_payment(uuid, numeric, text, date, text, text, date, date, text) from public, anon;
grant execute on function public.platform_record_payment(uuid, numeric, text, date, text, text, date, date, text) to authenticated;

create or replace function public.platform_payments(p_org uuid)
returns setof public.subscription_payments
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select * from public.subscription_payments sp where sp.organization_id = p_org order by sp.paid_on desc, sp.recorded_at desc;
end;
$$;
revoke all on function public.platform_payments(uuid) from public, anon;
grant execute on function public.platform_payments(uuid) to authenticated;

create or replace function public.platform_save_plan(
  p_code text,
  p_name text,
  p_vehicle_limit integer default null,
  p_monthly_price_amount numeric default null,
  p_monthly_price_currency text default 'MZN',
  p_active boolean default true,
  p_sort_order integer default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  insert into public.plans (code, name, vehicle_limit, monthly_price_amount, monthly_price_currency, active, sort_order)
  values (p_code, p_name, p_vehicle_limit, p_monthly_price_amount, p_monthly_price_currency, p_active, p_sort_order)
  on conflict (code) do update
    set name = excluded.name,
        vehicle_limit = excluded.vehicle_limit,
        monthly_price_amount = excluded.monthly_price_amount,
        monthly_price_currency = excluded.monthly_price_currency,
        active = excluded.active,
        sort_order = excluded.sort_order;
end;
$$;
revoke all on function public.platform_save_plan(text, text, integer, numeric, text, boolean, integer) from public, anon;
grant execute on function public.platform_save_plan(text, text, integer, numeric, text, boolean, integer) to authenticated;
