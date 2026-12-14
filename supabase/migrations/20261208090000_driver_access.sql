-- FleetOps MZ — driver access: a driver signs in to the FleetOps Driver mobile app.
--
-- Model:
--   * `drivers.user_id` links a driver to an Auth user. Drivers are NOT organization members:
--     `private.is_member()` stays false for them, so the tenant policies of every table keep
--     them out of the web application's data.
--   * A driver reads through the `driver_*` functions below, which return only what a driver
--     may see (their own record and trips, without revenue or customer finance).
--   * The login is created, reset and removed by the edge function `driver-access`, which is
--     the only writer of `drivers.user_id` (it runs with the service role).

-- ---------------------------------------------------------------------------------------------
-- Link driver ↔ Auth user
-- ---------------------------------------------------------------------------------------------
alter table public.drivers
  add column user_id           uuid references auth.users (id) on delete set null,
  add column access_granted_at timestamptz;

-- One login is one driver.
create unique index drivers_user_id_idx on public.drivers (user_id) where user_id is not null;

-- Members who edit drivers cannot hand the app access to an arbitrary user: only requests
-- without a signed-in user (service role, Auth itself when a user is deleted) change the link.
create or replace function private.drivers_guard_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.user_id is not null or new.access_granted_at is not null then
      raise exception 'driver app access is managed by the driver-access function' using errcode = '42501';
    end if;
  elsif new.user_id is distinct from old.user_id or new.access_granted_at is distinct from old.access_granted_at then
    raise exception 'driver app access is managed by the driver-access function' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger drivers_guard_access
  before insert or update on public.drivers
  for each row execute function private.drivers_guard_access();

-- The driver behind the current request. Inactive drivers lose access without losing the login.
create or replace function private.current_driver()
returns public.drivers
language sql
stable
security definer
set search_path = ''
as $$
  select d.*
  from public.drivers d
  where d.user_id = (select auth.uid())
    and d.status <> 'inactive';
$$;

revoke all on function private.current_driver() from public;
grant execute on function private.current_driver() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Managing access (called by the edge function with the manager's own token)
-- ---------------------------------------------------------------------------------------------
-- Who may give a driver access: the roles that manage drivers. SECURITY INVOKER: the driver is
-- read through the caller's policies, so a driver of another organization is "not found".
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
  if not private.has_role(v_driver.organization_id, array['owner', 'admin', 'fleet_manager']) then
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

revoke all on function public.driver_access_target(uuid) from public, anon;
grant execute on function public.driver_access_target(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- What the driver app reads
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'driver', jsonb_build_object(
      'id', v_driver.id,
      'organizationId', v_driver.organization_id,
      'employeeNumber', v_driver.employee_number,
      'firstName', v_driver.first_name,
      'lastName', v_driver.last_name,
      'phone', v_driver.phone,
      'licenceNumber', v_driver.licence_number,
      'licenceCategory', v_driver.licence_category,
      'licenceExpiry', v_driver.licence_expiry,
      'crossBorderAuthorized', v_driver.cross_border_authorized,
      'status', v_driver.status,
      'assignedVehicleId', v_driver.assigned_vehicle_id
    ),
    'organization', (
      select jsonb_build_object(
        'id', o.id,
        'displayName', o.display_name,
        'phone', o.phone,
        'timeZone', o.time_zone,
        'reportingCurrency', o.reporting_currency,
        'defaultLanguage', o.default_language
      )
      from public.organizations o
      where o.id = v_driver.organization_id
    ),
    'vehicle', (
      select private.driver_vehicle_json(v)
      from public.vehicles v
      where v.organization_id = v_driver.organization_id and v.id = v_driver.assigned_vehicle_id
    ),
    'trailer', (
      select private.driver_trailer_json(t)
      from public.vehicles v
      join public.trailers t on t.organization_id = v.organization_id and t.id = v.linked_trailer_id
      where v.organization_id = v_driver.organization_id and v.id = v_driver.assigned_vehicle_id
    )
  );
end;
$$;

-- The parts of a vehicle / trailer a driver works with.
create or replace function private.driver_vehicle_json(v public.vehicles)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', v.id,
    'plateNumber', v.plate_number,
    'fleetNumber', v.fleet_number,
    'make', v.make,
    'model', v.model,
    'type', v.type,
    'fuelType', v.fuel_type,
    'odometerKm', v.odometer_km,
    'tankCapacityL', v.tank_capacity_l
  );
$$;

create or replace function private.driver_trailer_json(t public.trailers)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id,
    'plateNumber', t.plate_number,
    'fleetNumber', t.fleet_number,
    'type', t.type,
    'capacityTonnes', t.capacity_tonnes
  );
$$;

revoke all on function private.driver_vehicle_json(public.vehicles) from public;
revoke all on function private.driver_trailer_json(public.trailers) from public;

-- The driver's own trips: the ones still to finish, and the last 180 days of history.
-- `p_since` returns only what changed after that moment (incremental refresh).
-- Revenue and the customer's commercial data are deliberately left out.
create or replace function public.driver_trips(p_since timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(trip.body order by trip.planned_departure), '[]'::jsonb)
    from (
      select
        t.planned_departure,
        jsonb_build_object(
          'id', t.id,
          'reference', t.reference,
          'status', t.status,
          'customerName', c.name,
          'customerReference', t.customer_reference,
          'origin', t.origin,
          'destination', t.destination,
          'waypoints', coalesce(to_jsonb(r.waypoints), '[]'::jsonb),
          'crossBorder', coalesce(r.cross_border, false),
          'borderPost', r.border_post,
          'plannedDistanceKm', t.planned_distance_km,
          'actualDistanceKm', t.actual_distance_km,
          'cargo', t.cargo,
          'plannedDeparture', t.planned_departure,
          'plannedArrival', t.planned_arrival,
          'actualDeparture', t.actual_departure,
          'actualArrival', t.actual_arrival,
          'delayReason', t.delay_reason,
          'notes', t.notes,
          'vehicle', private.driver_vehicle_json(v),
          'trailer', case when tl.id is null then null else private.driver_trailer_json(tl) end,
          'updatedAt', t.updated_at
        ) as body
      from public.trips t
      join public.customers c on c.organization_id = t.organization_id and c.id = t.customer_id
      join public.vehicles v on v.organization_id = t.organization_id and v.id = t.vehicle_id
      left join public.trailers tl on tl.organization_id = t.organization_id and tl.id = t.trailer_id
      left join public.routes r on r.organization_id = t.organization_id and r.id = t.route_id
      where t.organization_id = v_driver.organization_id
        and t.driver_id = v_driver.id
        and (t.status not in ('completed', 'cancelled') or t.planned_departure > now() - interval '180 days')
        and (p_since is null or t.updated_at > p_since)
    ) trip
  );
end;
$$;

revoke all on function public.driver_profile() from public, anon;
revoke all on function public.driver_trips(timestamptz) from public, anon;
grant execute on function public.driver_profile() to authenticated;
grant execute on function public.driver_trips(timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- A driver login is not a company account: it cannot start an organization of its own.
-- ---------------------------------------------------------------------------------------------
create or replace function private.reject_driver_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null and exists (select 1 from public.drivers d where d.user_id = new.user_id) then
    raise exception 'a driver login cannot be a member of an organization' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.reject_driver_organization() from public;

create trigger organization_members_reject_driver
  before insert or update of user_id on public.organization_members
  for each row execute function private.reject_driver_organization();
