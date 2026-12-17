-- FleetOps MZ — trip progress recorded by the driver in the FleetOps Driver mobile app.
--
-- Model:
--   * The seven trip statuses stay as they are. What a driver records in between (accepted, ready
--     to depart, arrived) is `trips.driver_step`, so reports and the dashboard are not affected.
--   * A driver changes a trip only through `driver_apply_operation()`. The phone may be offline
--     for hours: operations arrive late, in order, and possibly more than once. Each one carries
--     an id (a repeat is recognised) and is checked against the trip as it is now.
--   * Dispatch has the last word: an operation that no longer fits the trip is a "conflict" and
--     changes nothing. One that asks for what is already true is simply accepted.

-- ---------------------------------------------------------------------------------------------
-- What the driver recorded (nullable: create_trip() inserts whole rows)
-- ---------------------------------------------------------------------------------------------
alter table public.trips
  add column driver_step           text check (driver_step in ('accepted', 'ready_to_depart', 'arrived')),
  add column driver_step_at        timestamptz,
  -- The driver reported not being able to take the trip. It stays assigned until dispatch acts.
  add column driver_decline_reason text,
  add column driver_declined_at    timestamptz,
  add column end_odometer_km       integer check (end_odometer_km >= 0);

-- Which driver action an event of the timeline is; null for what the company records.
alter table public.trip_events
  add column driver_action text
    check (driver_action in ('accept', 'decline', 'ready', 'depart', 'delay', 'resume', 'arrive', 'deliver', 'complete'));

-- Keeps the driver's columns true whoever changes the trip. Only driver_apply_operation() (which
-- sets app.driver_operation for its transaction) writes them.
create or replace function private.trips_driver_progress()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.driver_operation', true), '') = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.driver_step := null;
    new.driver_step_at := null;
    new.driver_decline_reason := null;
    new.driver_declined_at := null;
    return new;
  end if;

  new.driver_step := old.driver_step;
  new.driver_step_at := old.driver_step_at;
  new.driver_decline_reason := old.driver_decline_reason;
  new.driver_declined_at := old.driver_declined_at;

  if new.status = 'delivered' and old.status <> 'delivered' and old.driver_step = 'arrived' and old.actual_arrival is null then
    -- Dispatch confirms the delivery: the arrival the driver recorded is the real one.
    new.actual_arrival := old.driver_step_at;
  end if;

  if new.driver_id is distinct from old.driver_id
     -- Planned -> preparing is dispatch getting ready: what the driver accepted still holds.
     or (new.status is distinct from old.status and not (old.status = 'planned' and new.status = 'preparing')) then
    new.driver_step := null;
    new.driver_step_at := null;
    new.driver_decline_reason := null;
    new.driver_declined_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.trips_driver_progress() from public;

create trigger trips_driver_progress before insert or update on public.trips
  for each row execute function private.trips_driver_progress();

-- ---------------------------------------------------------------------------------------------
-- Operations already applied, to recognise one the phone sends again. Not reachable by the API.
-- ---------------------------------------------------------------------------------------------
create table private.driver_operations (
  driver_id   uuid not null references public.drivers (id) on delete cascade,
  id          text not null check (length(id) between 1 and 100),
  trip_id     uuid not null references public.trips (id) on delete cascade,
  action      text not null,
  applied_at  timestamptz not null default now(),
  primary key (driver_id, id)
);
create index driver_operations_trip_idx on private.driver_operations (trip_id);
revoke all on private.driver_operations from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- One step of a trip, recorded by its driver.
--   p_operation: { id, tripId, action, occurredAt, note?, location?, endOdometerKm? }
--   answer:      { result: 'accepted' | 'duplicate' | 'conflict' | 'rejected' | 'retryable', code? }
-- "conflict": the trip changed meanwhile; "rejected": the data is wrong; "retryable": later.
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_apply_operation(p_operation jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver   public.drivers := private.current_driver();
  v_trip     public.trips;
  v_id       text := p_operation ->> 'id';
  v_action   text := p_operation ->> 'action';
  v_at       timestamptz;
  v_note     text := left(trim(coalesce(p_operation ->> 'note', '')), 1000);
  v_location text := left(trim(coalesce(p_operation ->> 'location', '')), 200);
  v_odometer numeric;
  v_rank     integer;   -- how far the trip is
  v_target   integer;   -- how far the action takes it
  v_status   text;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  if coalesce(length(v_id), 0) not between 1 and 100 then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;
  if v_action is null or v_action not in ('accept', 'decline', 'ready', 'depart', 'delay', 'resume', 'arrive', 'deliver', 'complete') then
    return jsonb_build_object('result', 'rejected', 'code', 'unknownAction');
  end if;

  -- The lock also makes two copies of the same operation wait for each other.
  select * into v_trip from public.trips
   where id = (p_operation ->> 'tripId')::uuid and organization_id = v_driver.organization_id
   for update;
  if exists (select 1 from private.driver_operations o where o.driver_id = v_driver.id and o.id = v_id) then
    return jsonb_build_object('result', 'duplicate');
  end if;
  if v_trip.id is null or v_trip.driver_id <> v_driver.id then
    return jsonb_build_object('result', 'conflict', 'code', 'tripNotAssigned');
  end if;
  if not private.org_writable(v_trip.organization_id) then
    return jsonb_build_object('result', 'retryable', 'code', 'companyReadOnly');
  end if;
  if v_trip.status = 'cancelled' then
    return jsonb_build_object('result', 'conflict', 'code', 'tripCancelled');
  end if;

  v_rank := case
    when v_trip.status in ('planned', 'preparing') then
      case v_trip.driver_step when 'ready_to_depart' then 2 when 'accepted' then 1 else 0 end
    when v_trip.status in ('in_transit', 'delayed') then case when v_trip.driver_step = 'arrived' then 4 else 3 end
    when v_trip.status = 'delivered' then 5
    else 6
  end;

  if v_action in ('accept', 'ready', 'depart', 'arrive', 'deliver', 'complete') then
    v_target := array_position(array['accept', 'ready', 'depart', 'arrive', 'deliver', 'complete'], v_action);
    if v_rank >= v_target then
      -- Already there (dispatch recorded it first): nothing to change, nothing to tell the driver.
      insert into private.driver_operations (driver_id, id, trip_id, action) values (v_driver.id, v_id, v_trip.id, v_action);
      return jsonb_build_object('result', 'accepted', 'code', 'alreadyDone');
    end if;
    if v_rank <> v_target - 1 then
      return jsonb_build_object('result', 'conflict', 'code', 'tripChanged');
    end if;
  elsif v_action = 'decline' and v_rank <> 0 or v_action in ('delay', 'resume') and v_rank <> 3 then
    return jsonb_build_object('result', 'conflict', 'code', 'tripChanged');
  elsif v_action = 'resume' and v_trip.status = 'in_transit' then
    insert into private.driver_operations (driver_id, id, trip_id, action) values (v_driver.id, v_id, v_trip.id, v_action);
    return jsonb_build_object('result', 'accepted', 'code', 'alreadyDone');
  end if;

  if v_action = 'complete' and p_operation ->> 'endOdometerKm' is not null then
    v_odometer := (p_operation ->> 'endOdometerKm')::numeric;
    if v_odometer < 0 or v_odometer > 9999999 then
      return jsonb_build_object('result', 'rejected', 'code', 'endOdometerInvalid');
    end if;
  end if;

  -- When it happened on the road, not when it reached the server. A phone with a wrong clock
  -- cannot put it in the future, before the trip existed, or before the departure.
  v_at := least(coalesce((p_operation ->> 'occurredAt')::timestamptz, now()), now());
  v_at := greatest(v_at, v_trip.created_at, v_trip.actual_departure, v_trip.driver_step_at);

  v_status := case v_action
    when 'ready' then 'preparing'
    when 'depart' then 'in_transit'
    when 'delay' then 'delayed'
    when 'resume' then 'in_transit'
    when 'arrive' then 'in_transit'   -- a delayed trip that arrived is no longer late on the road
    when 'deliver' then 'delivered'
    when 'complete' then 'completed'
    else v_trip.status
  end;

  perform set_config('app.driver_operation', 'on', true);
  update public.trips set
    status                = v_status,
    driver_step           = case v_action when 'accept' then 'accepted' when 'ready' then 'ready_to_depart' when 'arrive' then 'arrived' end,
    driver_step_at        = case when v_action in ('accept', 'ready', 'arrive') then v_at end,
    driver_decline_reason = case when v_action = 'decline' then v_note end,
    driver_declined_at    = case when v_action = 'decline' then v_at end,
    actual_departure      = case when v_action = 'depart' then coalesce(actual_departure, v_at) else actual_departure end,
    actual_arrival        = case when v_action = 'deliver' then coalesce(actual_arrival, driver_step_at, v_at) else actual_arrival end,
    actual_distance_km    = case when v_action = 'deliver' then coalesce(actual_distance_km, planned_distance_km) else actual_distance_km end,
    delay_reason          = case when v_action = 'delay' then v_note else delay_reason end,
    end_odometer_km       = case when v_action = 'complete' then coalesce(round(v_odometer)::integer, end_odometer_km) else end_odometer_km end
  where id = v_trip.id;
  perform set_config('app.driver_operation', 'off', true);

  insert into public.trip_events (organization_id, trip_id, occurred_at, type, status, location, note, driver_action)
  values (
    v_trip.organization_id, v_trip.id, v_at,
    case when v_action = 'delay' then 'delay' when v_status = v_trip.status then 'note' else 'status_change' end,
    case when v_action = 'delay' or v_status <> v_trip.status then v_status end,
    case when v_location <> '' then v_location
         when v_action = 'depart' then coalesce(v_trip.origin ->> 'city', '')
         when v_action in ('arrive', 'deliver', 'complete') then coalesce(v_trip.destination ->> 'city', '')
         else '' end,
    v_note, v_action
  );

  if v_action = 'decline' then
    -- A trip without a driver is urgent: dispatch hears about it without opening the trip.
    insert into public.notifications (organization_id, category, severity, title_key, message_key, params, link, dedupe_key)
    values (
      v_trip.organization_id, 'system', 'warning',
      'notifications.messages.tripDeclined.title', 'notifications.messages.tripDeclined.body',
      jsonb_build_object('trip', v_trip.reference, 'driver', trim(v_driver.first_name || ' ' || v_driver.last_name), 'reason', v_note),
      jsonb_build_array('/trips', v_trip.id::text),
      'trip_declined:' || v_driver.id || ':' || v_id
    )
    on conflict (organization_id, dedupe_key) do nothing;
  end if;

  insert into private.driver_operations (driver_id, id, trip_id, action) values (v_driver.id, v_id, v_trip.id, v_action);
  return jsonb_build_object('result', 'accepted');
end;
$$;
revoke all on function public.driver_apply_operation(jsonb) from public, anon;
grant execute on function public.driver_apply_operation(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- driver_trips(): the same as in 20261208090000, plus what the driver recorded.
-- ---------------------------------------------------------------------------------------------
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
          'driverStep', t.driver_step,
          'driverStepAt', t.driver_step_at,
          'declineReason', t.driver_decline_reason,
          'declinedAt', t.driver_declined_at,
          'endOdometerKm', t.end_odometer_km,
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

-- ---------------------------------------------------------------------------------------------
-- The audit log names the driver behind a change: a driver is not a member of the company.
-- The same as in 20261205130000, plus the lookup in drivers.
-- ---------------------------------------------------------------------------------------------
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
  if v_name is null then
    select trim(d.first_name || ' ' || d.last_name) into v_name
      from public.drivers d
     where d.organization_id = v_org and d.user_id = (select auth.uid());
  end if;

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
