-- Per-customer figures for the customer list (trips, revenue, average margin), computed from
-- trip_profitability so the list does not read the whole trip history into the browser.
-- Same rules as customerMetrics() in src/app/core/domain/customer-metrics.ts.
-- Runs with the caller's rights: Row Level Security decides which trips are counted.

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
      join public.trip_profitability p on p.trip_id = t.id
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

revoke all on function public.customer_metrics(uuid, date, date) from public, anon;
grant execute on function public.customer_metrics(uuid, date, date) to authenticated;
