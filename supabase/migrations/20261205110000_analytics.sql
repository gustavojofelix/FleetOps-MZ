-- FleetOps MZ — migration 10: figures computed by the database.
--
-- The browser used to load every trip, fuel record, expense and work order of the company to
-- compute margins, fuel checks and dashboard totals. These views and functions compute the same
-- figures next to the data, so a page only reads the rows it shows.
--
-- They mirror, rule by rule, the pure functions the app still uses and tests:
--   trip_profitability ............ core/domain/profitability.ts
--   fuel_analysis ................. core/domain/fuel-analysis.ts
--   dashboard_metrics() ........... features/dashboard/dashboard-metrics.ts
-- tools/db-tests/analytics-parity.test.ts compares both sides on the demo data.
--
-- Everything runs with the caller's rights (security_invoker / security invoker): Row Level
-- Security decides which rows are seen. Amounts are converted to the company's reporting
-- currency at the rate in force on the day of each transaction; days are company days.

-- ---------------------------------------------------------------------------------------------
-- Maintenance cost per km of each vehicle: completed work orders ÷ km driven on finished trips
-- (loaded leg plus the empty return leg). Vehicles without distance get 0.
-- ---------------------------------------------------------------------------------------------
create view public.vehicle_maintenance_cost_per_km
with (security_invoker = true) as
with cost as (
  select m.organization_id, m.vehicle_id,
         sum(round(private.convert_amount(m.organization_id, m.total_cost, m.currency, o.reporting_currency,
                                          coalesce(m.completed_date, m.planned_date)), 2)) as cost
    from public.maintenance_records m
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

-- ---------------------------------------------------------------------------------------------
-- Trip profitability
--   contribution margin = revenue − direct costs (fuel and non-rejected expenses of the trip)
-- Maintenance is not a direct cost: maintenance_allocation is informational only.
-- ---------------------------------------------------------------------------------------------
create view public.trip_profitability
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
    from public.trips t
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

-- ---------------------------------------------------------------------------------------------
-- Fuel analysis: every record against the previous record of the same vehicle.
-- A warning means "please review this reading"; it never asserts misuse.
-- ---------------------------------------------------------------------------------------------
create view public.fuel_analysis
with (security_invoker = true) as
with ordered as (
  select f.id as record_id, f.organization_id, f.vehicle_id, f.driver_id, f.trip_id, f."timestamp",
         f.odometer_km, f.litres, f.full_tank,
         f.total_amount_amount, f.total_amount_currency,
         f.litres * f.price_per_litre_amount as expected_total,
         f.price_per_litre_currency,
         v.tank_capacity_l, v.expected_consumption_l100km,
         lag(f.odometer_km) over (partition by f.vehicle_id order by f."timestamp", f.id) as previous_odometer_km
    from public.fuel_records f
    join public.vehicles v on v.id = f.vehicle_id
),
measured as (
  select o.*,
         case when o.previous_odometer_km is not null and o.odometer_km >= o.previous_odometer_km
              then o.odometer_km - o.previous_odometer_km end as distance_since_previous,
         -- L/100 km since the previous fill: only for a full tank and a positive distance.
         case when o.previous_odometer_km is not null and o.odometer_km > o.previous_odometer_km and o.full_tank
              then round(o.litres / (o.odometer_km - o.previous_odometer_km) * 100, 1) end as consumption_l100km
    from ordered o
),
flagged as (
  select m.*,
         coalesce(m.odometer_km < m.previous_odometer_km, false) as odometer_regression,
         m.litres > m.tank_capacity_l as exceeds_tank_capacity,
         coalesce(m.expected_consumption_l100km > 0 and m.consumption_l100km > m.expected_consumption_l100km * 1.25, false) as high_consumption,
         coalesce(m.expected_consumption_l100km > 0 and m.consumption_l100km < m.expected_consumption_l100km * 0.6, false) as low_consumption,
         m.total_amount_currency = m.price_per_litre_currency and m.expected_total > 0
           and abs(m.total_amount_amount - m.expected_total) / m.expected_total > 0.01 as total_mismatch
    from measured m
)
select record_id, organization_id, vehicle_id, driver_id, trip_id, "timestamp",
       odometer_km, previous_odometer_km, litres, tank_capacity_l, expected_consumption_l100km,
       total_amount_amount, total_amount_currency, round(expected_total, 2) as expected_total,
       distance_since_previous, consumption_l100km,
       odometer_regression, exceeds_tank_capacity, high_consumption, low_consumption, total_mismatch,
       odometer_regression or exceeds_tank_capacity or high_consumption or low_consumption or total_mismatch as has_warnings
  from flagged;

revoke all on public.vehicle_maintenance_cost_per_km from anon;
revoke all on public.trip_profitability from anon;
revoke all on public.fuel_analysis from anon;

-- ---------------------------------------------------------------------------------------------
-- Dashboard figures for a period (inclusive company days; null = open end)
--   trips ........ finished trips by planned departure      fuel ......... by timestamp
--   expenses ..... non-rejected, by date                    maintenance .. completed, by
--                                                                          completed or planned date
-- ---------------------------------------------------------------------------------------------
create or replace function private.period_metrics(p_org uuid, p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with org as (
    select o.reporting_currency as currency, o.time_zone from public.organizations o where o.id = p_org
  ),
  trips as (
    select count(*) as finished,
           coalesce(sum(p.revenue), 0) as revenue,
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
      from public.maintenance_records m, org
     where m.organization_id = p_org
       and m.status = 'completed'
       and (p_from is null or coalesce(m.completed_date, m.planned_date) >= p_from)
       and (p_to is null or coalesce(m.completed_date, m.planned_date) <= p_to)
  )
  select jsonb_build_object(
    'finishedTrips', trips.finished,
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
  from trips, fuel, expenses, maintenance;
$$;

-- Monthly points for the `p_months` months ending with the month of `p_end`, oldest first.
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
      from public.maintenance_records m, org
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

-- Everything the dashboard needs in one call: the period, the comparison period (when given),
-- the monthly trend and the counts behind the alerts.
create or replace function public.dashboard_metrics(
  p_org uuid,
  p_from date,
  p_to date,
  p_previous_from date default null,
  p_previous_to date default null,
  p_trend_months integer default 12
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with org as (
    select (now() at time zone o.time_zone)::date as today,
           coalesce((o.notification_settings ->> 'documentExpiryDays')::integer, 30) as warning_days
      from public.organizations o
     where o.id = p_org
  )
  select jsonb_build_object(
    'current', private.period_metrics(p_org, p_from, p_to),
    'previous', case when p_previous_from is null and p_previous_to is null then null
                     else private.period_metrics(p_org, p_previous_from, p_previous_to) end,
    'trend', private.monthly_trend(p_org, coalesce(p_to, org.today), least(greatest(p_trend_months, 1), 36)),
    'alerts', jsonb_build_object(
      'maintenanceOverdue', (select count(*) from public.maintenance_records m
                              where m.organization_id = p_org and m.status = 'scheduled' and m.planned_date < org.today),
      'documentsExpired', (select count(*) from public.documents d
                            where d.organization_id = p_org and d.expiry_date < org.today),
      'documentsExpiring', (select count(*) from public.documents d
                             where d.organization_id = p_org and d.expiry_date between org.today and org.today + org.warning_days),
      'expensesPending', (select count(*) from public.expenses e
                           where e.organization_id = p_org and e.approval_status = 'pending')
    )
  )
  from org;
$$;

revoke all on function private.period_metrics(uuid, date, date) from public;
revoke all on function private.monthly_trend(uuid, date, integer) from public;
grant execute on function private.period_metrics(uuid, date, date) to authenticated;
grant execute on function private.monthly_trend(uuid, date, integer) to authenticated;

revoke all on function public.dashboard_metrics(uuid, date, date, date, date, integer) from public, anon;
grant execute on function public.dashboard_metrics(uuid, date, date, date, date, integer) to authenticated;
