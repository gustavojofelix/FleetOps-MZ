-- What each role may read of the company's money.
--
--   costs ...... fuel, expenses, work order costs
--   revenue .... what a trip is charged, customer credit and balance, margins
--
-- Both are read by everyone but the dispatcher, who plans trips and sees work orders without the
-- amounts. Fuel and expenses are whole rows, so Row Level Security hides them. A trip's price, a
-- customer's credit and a work order's costs are columns of rows the dispatcher does need: those
-- columns cannot be read from the tables by anyone, and the app reads the *_visible views, where
-- they are null for whoever may not see them.
-- The same roles are in src/app/core/domain/permissions.ts.

-- ---------------------------------------------------------------------------------------------
-- Who may do what
-- ---------------------------------------------------------------------------------------------
create or replace function private.reads_costs(p_org uuid)
returns boolean language sql stable set search_path = '' as $$
  select private.has_role(p_org, array['owner', 'admin', 'fleet_manager', 'finance', 'viewer']);
$$;

create or replace function private.writes_revenue(p_org uuid)
returns boolean language sql stable set search_path = '' as $$
  select private.has_role(p_org, array['owner', 'admin', 'fleet_manager', 'finance']);
$$;

-- The caller's organizations where they have one of the roles. Used in the views as
-- `organization_id in (select …)`, which is worked out once per query and not once per row.
create or replace function private.organizations_as(p_roles text[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.organization_members m
   where m.user_id = (select auth.uid()) and m.status = 'active' and m.role = any (p_roles);
$$;

revoke all on function private.reads_costs(uuid) from public;
revoke all on function private.writes_revenue(uuid) from public;
revoke all on function private.organizations_as(text[]) from public;
grant execute on function private.reads_costs(uuid) to authenticated;
grant execute on function private.writes_revenue(uuid) to authenticated;
grant execute on function private.organizations_as(text[]) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Tables with columns that not every member may read
--
-- Creates <table>_visible and takes the hidden columns away from the table itself.
-- A migration that adds a column to one of these tables must call this again: until then the
-- new column can be read neither from the table nor from the view.
-- The view runs with its owner's rights (it reads columns the caller cannot), so it does the
-- tenant check itself, and it must never be writable.
-- ---------------------------------------------------------------------------------------------
create or replace function private.publish_visible(p_table text, p_hidden text[], p_readers text[])
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_view    text := p_table || '_visible';
  v_select  text;
  v_granted text;
begin
  select string_agg(
           case when a.attname = any (p_hidden)
                then format('(case when t.organization_id in (select private.organizations_as(%L::text[])) then t.%I end)::%s as %I',
                            p_readers, a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attname)
                else format('t.%I', a.attname) end, ', ' order by a.attnum),
         string_agg(quote_ident(a.attname), ', ' order by a.attnum) filter (where a.attname <> all (p_hidden))
    into v_select, v_granted
    from pg_catalog.pg_attribute a
   where a.attrelid = format('public.%I', p_table)::regclass and a.attnum > 0 and not a.attisdropped;

  execute format(
    'create or replace view public.%I with (security_invoker = false, security_barrier = true) as
       select %s from public.%I t
        where t.organization_id in (select private.organizations_as(array[''owner'', ''admin'', ''fleet_manager'', ''dispatcher'', ''finance'', ''viewer'']))',
    v_view, v_select, p_table);
  execute format('revoke all on public.%I from public, anon, authenticated', v_view);
  execute format('grant select on public.%I to authenticated', v_view);

  execute format('revoke select on public.%I from authenticated', p_table);
  execute format('grant select (%s) on public.%I to authenticated', v_granted, p_table);
end;
$$;
revoke all on function private.publish_visible(text, text[], text[]) from public;

select private.publish_visible('trips', array['revenue_amount', 'revenue_currency'],
                               array['owner', 'admin', 'fleet_manager', 'finance', 'viewer']);
select private.publish_visible('customers', array['credit_limit_amount', 'credit_limit_currency', 'outstanding_balance_amount', 'outstanding_balance_currency'],
                               array['owner', 'admin', 'fleet_manager', 'finance', 'viewer']);
select private.publish_visible('maintenance_records', array['parts_cost', 'labour_cost', 'total_cost'],
                               array['owner', 'admin', 'fleet_manager', 'finance', 'viewer']);

-- ---------------------------------------------------------------------------------------------
-- Rows of costs: fuel, expenses, their receipts and their notifications
-- ---------------------------------------------------------------------------------------------
drop policy fuel_records_select on public.fuel_records;
create policy fuel_records_select on public.fuel_records for select to authenticated
  using ((select private.reads_costs(organization_id)));

drop policy expenses_select on public.expenses;
create policy expenses_select on public.expenses for select to authenticated
  using ((select private.reads_costs(organization_id)));

drop policy files_select on storage.objects;
create policy files_select on storage.objects for select to authenticated
  using (bucket_id = 'files' and case
    when split_part(name, '/', 2) in ('fuel', 'expenses') then (select private.reads_costs(private.file_org(name)))
    else (select private.is_member(private.file_org(name)))
  end);

drop policy notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (case
    when category in ('fuel_anomaly', 'expense_approval') then (select private.reads_costs(organization_id))
    else (select private.is_member(organization_id))
  end);

-- ---------------------------------------------------------------------------------------------
-- Writing revenue and credit: the dispatcher writes trips and customers, but not these columns.
-- Work without a user (jobs, seeds) and the driver's steps never change them.
-- ---------------------------------------------------------------------------------------------
create or replace function private.guard_trip_revenue()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is null or private.writes_revenue(new.organization_id) then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.revenue_amount <> 0)
     or (tg_op = 'UPDATE' and (new.revenue_amount, new.revenue_currency) is distinct from (old.revenue_amount, old.revenue_currency)) then
    raise exception 'this role cannot set the value of a trip' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger trips_guard_revenue before insert or update on public.trips
  for each row execute function private.guard_trip_revenue();

create or replace function private.guard_customer_credit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is null or private.writes_revenue(new.organization_id) then
    return new;
  end if;
  if (tg_op = 'INSERT' and (new.credit_limit_amount <> 0 or new.outstanding_balance_amount <> 0))
     or (tg_op = 'UPDATE'
         and (new.credit_limit_amount, new.credit_limit_currency, new.outstanding_balance_amount, new.outstanding_balance_currency)
             is distinct from (old.credit_limit_amount, old.credit_limit_currency, old.outstanding_balance_amount, old.outstanding_balance_currency)) then
    raise exception 'this role cannot set the credit of a customer' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger customers_guard_credit before insert or update on public.customers
  for each row execute function private.guard_customer_credit();

-- Finance prices a trip without being able to edit the rest of it, also after it has finished.
create or replace function public.set_trip_revenue(p_trip_id uuid, p_amount numeric, p_currency text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select t.organization_id into v_org from public.trips t where t.id = p_trip_id;
  -- The same answer for a trip that does not exist and one of another company.
  if v_org is null or not private.is_member(v_org) then
    raise exception 'trip % not found', p_trip_id using errcode = 'P0002';
  end if;
  if not private.writes_revenue(v_org) then
    raise exception 'this role cannot set the value of a trip' using errcode = '42501';
  end if;
  if not private.org_writable(v_org) then
    raise exception 'the subscription of this company does not allow changes' using errcode = 'FL002';
  end if;
  update public.trips set revenue_amount = p_amount, revenue_currency = p_currency where id = p_trip_id;
end;
$$;
revoke all on function public.set_trip_revenue(uuid, numeric, text) from public, anon;
grant execute on function public.set_trip_revenue(uuid, numeric, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- change_trip_status(): as in 20261111150000, reading only the columns it needs (the whole row
-- can no longer be read from the table).
-- ---------------------------------------------------------------------------------------------
create or replace function public.change_trip_status(p_trip_id uuid, p_status text, p_note text default '', p_delay_reason text default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_trip record;
begin
  select organization_id, origin, destination into v_trip from public.trips where id = p_trip_id for update;
  if not found then
    raise exception 'trip % not found', p_trip_id using errcode = 'P0002';
  end if;

  update public.trips set
    status             = p_status,
    actual_departure   = case when p_status in ('planned', 'preparing') then null
                              when p_status = 'in_transit' then coalesce(actual_departure, now())
                              else actual_departure end,
    actual_arrival     = case when p_status in ('planned', 'preparing') then null
                              when p_status = 'delivered' then coalesce(actual_arrival, now())
                              else actual_arrival end,
    actual_distance_km = case when p_status = 'delivered' then coalesce(actual_distance_km, planned_distance_km)
                              else actual_distance_km end,
    delay_reason       = case when p_status = 'delayed' then coalesce(p_delay_reason, delay_reason) else delay_reason end
  where id = p_trip_id;

  insert into public.trip_events (organization_id, trip_id, type, status, location, note)
  values (
    v_trip.organization_id, p_trip_id,
    case when p_status = 'delayed' then 'delay' else 'status_change' end,
    p_status,
    case when p_status in ('delivered', 'completed') then coalesce(v_trip.destination ->> 'city', '') else coalesce(v_trip.origin ->> 'city', '') end,
    case when p_status = 'delayed' then coalesce(p_delay_reason, p_note, '') else coalesce(p_note, '') end
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The figures of 20261205110000 and 20261205120000, reading the amounts from the views above.
-- They still run with the caller's rights: a dispatcher gets the trip counts and no money.
-- ---------------------------------------------------------------------------------------------
create or replace view public.vehicle_maintenance_cost_per_km
with (security_invoker = true) as
with cost as (
  select m.organization_id, m.vehicle_id,
         sum(round(private.convert_amount(m.organization_id, m.total_cost, m.currency, o.reporting_currency,
                                          coalesce(m.completed_date, m.planned_date)), 2)) as cost
    from public.maintenance_records_visible m
    join public.organizations o on o.id = m.organization_id
   where m.status = 'completed'
   group by m.organization_id, m.vehicle_id
),
distance as (
  select t.organization_id, t.vehicle_id,
         sum(coalesce(t.actual_distance_km, t.planned_distance_km) * 2) as km
    from public.trips t
   where t.status in ('delivered', 'completed')
   group by t.organization_id, t.vehicle_id
)
select c.organization_id, c.vehicle_id,
       case when coalesce(d.km, 0) > 0 then c.cost / d.km else 0 end as cost_per_km
  from cost c
  left join distance d on d.organization_id = c.organization_id and d.vehicle_id = c.vehicle_id;

create or replace view public.trip_profitability
with (security_invoker = true) as
with base as (
  select t.id as trip_id, t.organization_id, t.status, t.planned_departure,
         t.customer_id, t.vehicle_id, t.driver_id, t.trailer_id, t.route_id,
         o.reporting_currency as currency,
         t.revenue_amount as revenue_original_amount,
         t.revenue_currency as revenue_original_currency,
         case when t.status = 'cancelled' then 0
              else round(private.convert_amount(t.organization_id, t.revenue_amount, t.revenue_currency, o.reporting_currency,
                                                (t.planned_departure at time zone o.time_zone)::date), 2)
         end as revenue,
         coalesce(t.actual_distance_km, t.planned_distance_km, 0) as distance_km,
         coalesce(fuel.cost, 0) as cost_fuel,
         coalesce(expenses.tolls_fees, 0) as cost_tolls_fees,
         coalesce(expenses.driver_allowance, 0) as cost_driver_allowance,
         coalesce(expenses.other, 0) as cost_other,
         coalesce(mk.cost_per_km, 0) as maintenance_cost_per_km,
         t.revenue_currency <> o.reporting_currency or coalesce(fuel.converted, false) or coalesce(expenses.converted, false) as uses_conversion
    from public.trips_visible t
    join public.organizations o on o.id = t.organization_id
    left join lateral (
      select round(sum(private.convert_amount(f.organization_id, f.total_amount_amount, f.total_amount_currency, o.reporting_currency,
                                              (f."timestamp" at time zone o.time_zone)::date)), 2) as cost,
             bool_or(f.total_amount_currency <> o.reporting_currency) as converted
        from public.fuel_records f
       where f.trip_id = t.id
    ) fuel on true
    left join lateral (
      select sum(e.converted_amount) filter (where e.category in ('tolls', 'border_fees', 'permits', 'parking')) as tolls_fees,
             sum(e.converted_amount) filter (where e.category = 'driver_allowance') as driver_allowance,
             sum(e.converted_amount) filter (where e.category not in ('tolls', 'border_fees', 'permits', 'parking', 'driver_allowance')) as other,
             bool_or(e.amount_currency <> o.reporting_currency) as converted
        from (
          select x.category, x.amount_currency,
                 round(private.convert_amount(x.organization_id, x.amount_amount, x.amount_currency, o.reporting_currency, x.date), 2) as converted_amount
            from public.expenses x
           where x.trip_id = t.id and x.approval_status <> 'rejected'
        ) e
    ) expenses on true
    left join public.vehicle_maintenance_cost_per_km mk
           on mk.organization_id = t.organization_id and mk.vehicle_id = t.vehicle_id
   where t.revenue_amount is not null   -- null: the caller may not see revenue
),
totals as (
  select b.*, b.cost_fuel + b.cost_tolls_fees + b.cost_driver_allowance + b.cost_other as total_direct_costs
    from base b
)
select trip_id, organization_id, status, planned_departure, customer_id, vehicle_id, driver_id, trailer_id, route_id,
       currency, revenue, revenue_original_amount, revenue_original_currency,
       cost_fuel, cost_tolls_fees, cost_driver_allowance, cost_other, total_direct_costs,
       revenue - total_direct_costs as contribution_margin,
       case when revenue = 0 then null else (revenue - total_direct_costs) / revenue end as margin_ratio,
       distance_km,
       case when distance_km > 0 then round(total_direct_costs / distance_km, 2) end as cost_per_km,
       case when distance_km > 0 then round(revenue / distance_km, 2) end as revenue_per_km,
       round(maintenance_cost_per_km * distance_km, 2) as maintenance_allocation,
       status in ('planned', 'preparing', 'in_transit', 'delayed') as provisional,
       uses_conversion
  from totals;

create or replace function private.period_metrics(p_org uuid, p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with org as (
    select o.reporting_currency as currency, o.time_zone from public.organizations o where o.id = p_org
  ),
  -- Counted on the trips themselves: everyone sees how many, not everyone sees the money.
  finished as (
    select count(*) as trips
      from public.trips t, org
     where t.organization_id = p_org
       and t.status in ('delivered', 'completed')
       and (p_from is null or (t.planned_departure at time zone org.time_zone)::date >= p_from)
       and (p_to is null or (t.planned_departure at time zone org.time_zone)::date <= p_to)
  ),
  trips as (
    select coalesce(sum(p.revenue), 0) as revenue,
           coalesce(sum(p.total_direct_costs), 0) as direct_costs,
           coalesce(bool_or(p.uses_conversion), false) as converted
      from public.trip_profitability p, org
     where p.organization_id = p_org
       and p.status in ('delivered', 'completed')
       and (p_from is null or (p.planned_departure at time zone org.time_zone)::date >= p_from)
       and (p_to is null or (p.planned_departure at time zone org.time_zone)::date <= p_to)
  ),
  fuel as (
    select coalesce(sum(a.litres), 0) as litres,
           coalesce(sum(round(private.convert_amount(p_org, a.total_amount_amount, a.total_amount_currency, org.currency,
                                                     (a."timestamp" at time zone org.time_zone)::date), 2)), 0) as cost,
           count(*) filter (where a.has_warnings) as warnings,
           coalesce(bool_or(a.total_amount_currency <> org.currency), false) as converted
      from public.fuel_analysis a, org
     where a.organization_id = p_org
       and (p_from is null or (a."timestamp" at time zone org.time_zone)::date >= p_from)
       and (p_to is null or (a."timestamp" at time zone org.time_zone)::date <= p_to)
  ),
  expenses as (
    select coalesce(sum(e.amount) filter (where e.category in ('tolls', 'border_fees', 'permits', 'parking')), 0) as tolls_fees,
           coalesce(sum(e.amount) filter (where e.category = 'driver_allowance'), 0) as driver_allowance,
           coalesce(sum(e.amount) filter (where e.category not in ('tolls', 'border_fees', 'permits', 'parking', 'driver_allowance')), 0) as other,
           coalesce(bool_or(e.amount_currency <> e.currency), false) as converted
      from (
        select x.category, x.amount_currency, org.currency,
               round(private.convert_amount(p_org, x.amount_amount, x.amount_currency, org.currency, x.date), 2) as amount
          from public.expenses x, org
         where x.organization_id = p_org
           and x.approval_status <> 'rejected'
           and (p_from is null or x.date >= p_from)
           and (p_to is null or x.date <= p_to)
      ) e
  ),
  maintenance as (
    select coalesce(sum(round(private.convert_amount(p_org, m.total_cost, m.currency, org.currency,
                                                     coalesce(m.completed_date, m.planned_date)), 2)), 0) as cost,
           coalesce(bool_or(m.currency <> org.currency), false) as converted
      from public.maintenance_records_visible m, org
     where m.organization_id = p_org
       and m.status = 'completed'
       and (p_from is null or coalesce(m.completed_date, m.planned_date) >= p_from)
       and (p_to is null or coalesce(m.completed_date, m.planned_date) <= p_to)
  )
  select jsonb_build_object(
    'finishedTrips', finished.trips,
    'revenue', trips.revenue,
    'directCosts', trips.direct_costs,
    'contributionMargin', trips.revenue - trips.direct_costs,
    'marginRatio', case when trips.revenue = 0 then null else (trips.revenue - trips.direct_costs) / trips.revenue end,
    'operatingExpenses', fuel.cost + expenses.tolls_fees + expenses.driver_allowance + maintenance.cost + expenses.other,
    'costBreakdown', jsonb_build_object(
      'fuel', fuel.cost,
      'tolls_fees', expenses.tolls_fees,
      'driver_allowance', expenses.driver_allowance,
      'maintenance', maintenance.cost,
      'other', expenses.other
    ),
    'fuelLitres', fuel.litres,
    'fuelCost', fuel.cost,
    'maintenanceCost', maintenance.cost,
    'fuelWarnings', fuel.warnings,
    'mixedCurrencies', trips.converted or fuel.converted or expenses.converted or maintenance.converted
  )
  from finished, trips, fuel, expenses, maintenance;
$$;

create or replace function private.monthly_trend(p_org uuid, p_end date, p_months integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with org as (
    select o.reporting_currency as currency, o.time_zone from public.organizations o where o.id = p_org
  ),
  months as (
    select to_char(date_trunc('month', p_end) - make_interval(months => n), 'YYYY-MM') as month
      from generate_series(0, p_months - 1) n
  ),
  trips as (
    select to_char(p.planned_departure at time zone org.time_zone, 'YYYY-MM') as month,
           sum(p.revenue) as revenue, sum(p.total_direct_costs) as direct_costs
      from public.trip_profitability p, org
     where p.organization_id = p_org and p.status in ('delivered', 'completed')
     group by 1
  ),
  fuel as (
    select to_char(f."timestamp" at time zone org.time_zone, 'YYYY-MM') as month,
           sum(f.litres) as litres,
           sum(round(private.convert_amount(p_org, f.total_amount_amount, f.total_amount_currency, org.currency,
                                            (f."timestamp" at time zone org.time_zone)::date), 2)) as cost
      from public.fuel_records f, org
     where f.organization_id = p_org
     group by 1
  ),
  maintenance as (
    select to_char(coalesce(m.completed_date, m.planned_date), 'YYYY-MM') as month,
           sum(round(private.convert_amount(p_org, m.total_cost, m.currency, org.currency,
                                            coalesce(m.completed_date, m.planned_date)), 2)) as cost
      from public.maintenance_records_visible m, org
     where m.organization_id = p_org and m.status = 'completed'
     group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'month', months.month,
           'revenue', coalesce(trips.revenue, 0),
           'directCosts', coalesce(trips.direct_costs, 0),
           'fuelLitres', coalesce(fuel.litres, 0),
           'fuelCost', coalesce(fuel.cost, 0),
           'maintenanceCost', coalesce(maintenance.cost, 0)
         ) order by months.month), '[]'::jsonb)
    from months
    left join trips on trips.month = months.month
    left join fuel on fuel.month = months.month
    left join maintenance on maintenance.month = months.month;
$$;

create or replace function public.customer_metrics(p_org uuid, p_from date default null, p_to date default null)
returns table (
  customer_id       uuid,
  trips_total       integer,
  trips_active      integer,
  trips_in_period   integer,
  revenue_total     numeric,
  revenue_in_period numeric,
  finished_trips    integer,
  margin_ratio      numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with org as (
    select o.time_zone from public.organizations o where o.id = p_org
  ),
  rows as (
    select t.customer_id,
           t.status,
           t.status in ('delivered', 'completed') as finished,
           p.revenue,
           p.contribution_margin,
           -- Day used for the period: actual arrival once delivered, planned departure before.
           ((case when t.status in ('delivered', 'completed') then coalesce(t.actual_arrival, t.planned_arrival)
                  else t.planned_departure end) at time zone org.time_zone)::date as reporting_day
      from public.trips t
      left join public.trip_profitability p on p.trip_id = t.id
     cross join org
     where t.organization_id = p_org and t.status <> 'cancelled'
  ),
  flagged as (
    select r.*, (p_from is null or r.reporting_day >= p_from) and (p_to is null or r.reporting_day <= p_to) as in_period
      from rows r
  )
  select f.customer_id,
         count(*)::integer,
         count(*) filter (where f.status in ('preparing', 'in_transit', 'delayed'))::integer,
         count(*) filter (where f.in_period)::integer,
         coalesce(sum(f.revenue) filter (where f.finished), 0),
         coalesce(sum(f.revenue) filter (where f.finished and f.in_period), 0),
         count(*) filter (where f.finished)::integer,
         case when coalesce(sum(f.revenue) filter (where f.finished and f.revenue > 0), 0) > 0
              then sum(f.contribution_margin) filter (where f.finished and f.revenue > 0)
                   / sum(f.revenue) filter (where f.finished and f.revenue > 0)
         end
    from flagged f
   group by f.customer_id;
$$;
