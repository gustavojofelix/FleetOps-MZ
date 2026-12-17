-- FleetOps MZ — vehicle inspections and incidents recorded by the driver in the FleetOps Driver app.
--
-- Model:
--   * `inspections` keeps the checklist a driver filled in before a trip; `incidents` keeps a
--     breakdown, an accident or another problem. Like the proof of delivery: the phone chooses the
--     id, the record arrives first and names its photos, and only those can be uploaded.
--   * What the driver recorded is evidence and does not change. The office adds to an incident:
--     acknowledged or resolved, and an answer that the driver reads in the app.
--   * The records do not change the trip, the steps do (`driver_apply_operation()`). A failed
--     inspection or an incident that stops the truck is `trips.driver_block`, next to
--     `driver_step`: the trip keeps its place and the office sees why it is not moving.
--   * An incident is never refused because the trip changed hands: it is kept without the trip.
--   * Whether a trip needs an inspection before it leaves is a setting of the company. It starts
--     switched off, so that no trip already planned is held back.

alter table public.organizations
  add column require_pre_trip_inspection boolean not null default false;

-- ---------------------------------------------------------------------------------------------
-- What keeps a trip from moving
-- ---------------------------------------------------------------------------------------------
alter table public.trips
  add column driver_block     text check (driver_block in ('inspection', 'incident')),
  add column driver_block_at  timestamptz;

alter table public.trip_events drop constraint trip_events_driver_action_check;
alter table public.trip_events add constraint trip_events_driver_action_check
  check (driver_action in ('accept', 'decline', 'ready', 'depart', 'delay', 'resume', 'arrive', 'deliver', 'deliver_failed', 'complete',
                           'inspection_failed', 'incident'));

-- The same as in 20261217090000, plus the block.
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
    new.driver_block := null;
    new.driver_block_at := null;
    return new;
  end if;

  new.driver_step := old.driver_step;
  new.driver_step_at := old.driver_step_at;
  new.driver_decline_reason := old.driver_decline_reason;
  new.driver_declined_at := old.driver_declined_at;
  new.driver_block := old.driver_block;
  new.driver_block_at := old.driver_block_at;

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
    new.driver_block := null;
    new.driver_block_at := null;
  elsif new.vehicle_id <> old.vehicle_id and old.driver_block = 'inspection' then
    -- Another truck: the one that failed the inspection stays behind.
    new.driver_block := null;
    new.driver_block_at := null;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- driver_apply_operation(): the same as in 20261217090000, plus the actions "inspection_failed"
-- and "incident", and "resume" after an incident before the departure or at the destination.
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
  if v_action is null or v_action not in ('accept', 'decline', 'ready', 'depart', 'delay', 'resume', 'arrive', 'deliver', 'complete',
                                          'inspection_failed', 'incident') then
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
  elsif v_action = 'decline' and v_rank <> 0
     or v_action = 'delay' and v_rank <> 3
     or v_action = 'inspection_failed' and v_rank not in (1, 2)
     or v_action = 'incident' and v_rank not in (2, 3, 4)
     -- Before the departure and at the destination there is only something to resume after an incident.
     or v_action = 'resume' and not (v_rank = 3 or (v_rank in (2, 4) and coalesce(v_trip.driver_block, '') = 'incident')) then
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
  v_at := greatest(v_at, v_trip.created_at, v_trip.actual_departure, v_trip.driver_step_at, v_trip.driver_block_at);

  v_status := case v_action
    when 'ready' then 'preparing'
    when 'depart' then 'in_transit'
    when 'delay' then 'delayed'
    when 'incident' then case when v_rank = 3 then 'delayed' else v_trip.status end
    when 'resume' then case when v_rank = 3 then 'in_transit' else v_trip.status end
    when 'arrive' then 'in_transit'   -- a delayed trip that arrived is no longer late on the road
    when 'deliver' then 'delivered'
    when 'complete' then 'completed'
    else v_trip.status
  end;

  perform set_config('app.driver_operation', 'on', true);
  update public.trips set
    status                = v_status,
    -- An incident does not undo how far the trip is; a failed inspection undoes "ready".
    driver_step           = case v_action when 'accept' then 'accepted' when 'ready' then 'ready_to_depart' when 'arrive' then 'arrived'
                                          when 'inspection_failed' then 'accepted' when 'incident' then driver_step when 'resume' then driver_step end,
    driver_step_at        = case when v_action in ('accept', 'ready', 'arrive', 'inspection_failed') then v_at
                                 when v_action in ('incident', 'resume') then driver_step_at end,
    driver_block          = case v_action when 'inspection_failed' then 'inspection' when 'incident' then 'incident' end,
    driver_block_at       = case when v_action in ('inspection_failed', 'incident') then v_at end,
    driver_decline_reason = case when v_action = 'decline' then v_note end,
    driver_declined_at    = case when v_action = 'decline' then v_at end,
    actual_departure      = case when v_action = 'depart' then coalesce(actual_departure, v_at) else actual_departure end,
    actual_arrival        = case when v_action = 'deliver' then coalesce(actual_arrival, driver_step_at, v_at) else actual_arrival end,
    actual_distance_km    = case when v_action = 'deliver' then coalesce(actual_distance_km, planned_distance_km) else actual_distance_km end,
    delay_reason          = case when v_action = 'delay' then v_note
                                 when v_action = 'incident' and v_rank = 3 then left(v_note, 300)
                                 else delay_reason end,
    end_odometer_km       = case when v_action = 'complete' then coalesce(round(v_odometer)::integer, end_odometer_km) else end_odometer_km end
  where id = v_trip.id;
  perform set_config('app.driver_operation', 'off', true);

  insert into public.trip_events (organization_id, trip_id, occurred_at, type, status, location, note, driver_action)
  values (
    v_trip.organization_id, v_trip.id, v_at,
    case when v_action = 'delay' or (v_action = 'incident' and v_status <> v_trip.status) then 'delay'
         when v_status = v_trip.status then 'note' else 'status_change' end,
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

-- driver_trips(): the same as in 20261217090000, plus the block and the setting of the company.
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
          'block', t.driver_block,
          'blockedAt', t.driver_block_at,
          'inspectionRequired', o.require_pre_trip_inspection,
          'delayReason', t.delay_reason,
          'notes', t.notes,
          'vehicle', private.driver_vehicle_json(v),
          'trailer', case when tl.id is null then null else private.driver_trailer_json(tl) end,
          'updatedAt', t.updated_at
        ) as body
      from public.trips t
      join public.organizations o on o.id = t.organization_id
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
-- Inspections
-- ---------------------------------------------------------------------------------------------
create table public.inspections (
  id                           uuid primary key,        -- chosen by the phone, to recognise a repeat
  organization_id              uuid not null references public.organizations (id) on delete cascade,
  trip_id                      uuid,
  vehicle_id                   uuid,
  trailer_id                   uuid,
  driver_id                    uuid,
  type                         text not null default 'preTrip' check (type in ('preTrip', 'postTrip')),
  started_at                   timestamptz not null,
  submitted_at                 timestamptz not null,
  odometer_km                  integer not null check (odometer_km >= 0),
  -- [{ code, category, safetyCritical, result: pass | fail | na, notes, photoFileNames }]
  items                        jsonb not null,
  general_notes                text not null default '',
  has_safety_critical_failure  boolean not null,
  incident_id                  uuid,                    -- no foreign key: either can arrive first
  photo_file_names             text[] not null default '{}',
  received_files               text[] not null default '{}',   -- which of them are stored already
  created_at                   timestamptz not null default now(),
  foreign key (organization_id, trip_id)    references public.trips    (organization_id, id) on delete set null (trip_id),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete set null (vehicle_id),
  foreign key (organization_id, trailer_id) references public.trailers (organization_id, id) on delete set null (trailer_id),
  foreign key (organization_id, driver_id)  references public.drivers  (organization_id, id) on delete set null (driver_id)
);
create index inspections_trip_idx on public.inspections (organization_id, trip_id);
create index inspections_vehicle_idx on public.inspections (vehicle_id);
create index inspections_trailer_idx on public.inspections (trailer_id);
create index inspections_driver_idx on public.inspections (driver_id);

alter table public.inspections enable row level security;
revoke all on public.inspections from anon, authenticated;
grant select on public.inspections to authenticated;
create policy inspections_select on public.inspections for select to authenticated
  using ((select private.is_member(organization_id)));

-- ---------------------------------------------------------------------------------------------
-- Incidents
-- ---------------------------------------------------------------------------------------------
create table public.incidents (
  id                    uuid primary key,               -- chosen by the phone, to recognise a repeat
  organization_id       uuid not null references public.organizations (id) on delete cascade,
  -- Short enough to say on the phone.
  reference             text not null generated always as ('INC-' || upper(left(id::text, 6))) stored,
  trip_id               uuid,
  vehicle_id            uuid,
  driver_id             uuid,
  type                  text not null check (type in ('breakdown', 'accident', 'delay', 'cargoDamage', 'theft', 'roadObstruction', 'safetyIssue', 'other')),
  severity              text not null check (severity in ('low', 'medium', 'high', 'critical')),
  description           text not null check (length(description) > 0),
  immediate_action      text not null default '',
  location              text not null default '',
  occurred_at           timestamptz not null,
  stops_trip            boolean not null default false,  -- the driver cannot continue
  source                text not null default 'driver' check (source in ('driver', 'inspection')),
  inspection_id         uuid,                            -- no foreign key: either can arrive first
  photo_file_names      text[] not null default '{}',
  received_files        text[] not null default '{}',
  -- What the office adds
  status                text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  response              text not null default '' check (length(response) <= 1000),   -- the driver reads it
  acknowledged_at       timestamptz,
  acknowledged_by_name  text not null default '',
  resolved_at           timestamptz,
  resolved_by_name      text not null default '',
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (organization_id, trip_id)    references public.trips    (organization_id, id) on delete set null (trip_id),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete set null (vehicle_id),
  foreign key (organization_id, driver_id)  references public.drivers  (organization_id, id) on delete set null (driver_id)
);
create index incidents_org_occurred_idx on public.incidents (organization_id, occurred_at desc);
create index incidents_trip_idx on public.incidents (trip_id);
create index incidents_vehicle_idx on public.incidents (vehicle_id);
create index incidents_driver_idx on public.incidents (driver_id);

alter table public.incidents enable row level security;
revoke all on public.incidents from anon, authenticated;
grant select on public.incidents to authenticated;
grant update (status, response) on public.incidents to authenticated;
create policy incidents_select on public.incidents for select to authenticated
  using ((select private.is_member(organization_id)));
create policy incidents_update on public.incidents for update to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin', 'fleet_manager', 'dispatcher'])))
  with check ((select private.has_role(organization_id, array['owner', 'admin', 'fleet_manager', 'dispatcher'])));
select private.apply_writable_policies('incidents');

-- Who dealt with it, and when.
create or replace function private.stamp_incident()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if new.status = old.status then
    return new;
  end if;
  select m.full_name into v_name from public.organization_members m
   where m.organization_id = new.organization_id and m.user_id = (select auth.uid()) limit 1;
  if new.status = 'open' then
    new.acknowledged_at := null;
    new.acknowledged_by_name := '';
  elsif old.acknowledged_at is null then
    new.acknowledged_at := now();
    new.acknowledged_by_name := coalesce(v_name, '');
  end if;
  new.resolved_at := case when new.status = 'resolved' then now() end;
  new.resolved_by_name := case when new.status = 'resolved' then coalesce(v_name, '') else '' end;
  return new;
end;
$$;
revoke all on function private.stamp_incident() from public;
create trigger incidents_stamp before update of status on public.incidents
  for each row execute function private.stamp_incident();
create trigger incidents_set_updated_at before update on public.incidents
  for each row execute function private.set_updated_at();
-- Not for the photos that arrive afterwards.
create trigger incidents_audit after insert or update of status, response on public.incidents
  for each row execute function private.audit();

-- ---------------------------------------------------------------------------------------------
-- The trip a record belongs to: one the driver has, or worked on before. Null: kept without.
-- ---------------------------------------------------------------------------------------------
create or replace function private.driver_record_trip(p_driver public.drivers, p_trip_id uuid)
returns public.trips
language sql
stable
security definer
set search_path = ''
as $$
  select t.* from public.trips t
   where t.id = p_trip_id
     and t.organization_id = p_driver.organization_id
     and (t.driver_id = p_driver.id
          or exists (select 1 from private.driver_operations o where o.trip_id = t.id and o.driver_id = p_driver.id));
$$;
revoke all on function private.driver_record_trip(public.drivers, uuid) from public;

-- File names of photos; null when one of them is not such a name or there are too many.
create or replace function private.photo_names(p_names jsonb, p_max integer)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case
    when count(*) > p_max or coalesce(bool_or(photo.name is null or photo.name !~ '^photo-[A-Za-z0-9._-]{1,100}$'), false) then null
    else coalesce(array_agg(photo.name order by photo.position), '{}')
  end
  from jsonb_array_elements_text(case when jsonb_typeof(p_names) = 'array' then p_names else '[]'::jsonb end) with ordinality photo(name, position);
$$;
revoke all on function private.photo_names(jsonb, integer) from public;

-- ---------------------------------------------------------------------------------------------
-- One incident.
--   p_incident: { id, tripId?, vehicleId?, type, severity, description, immediateAction?, location?,
--                 occurredAt, stopsTrip?, inspectionId?, photoFileNames? }
--   answer:     as driver_submit_delivery()
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_submit_incident(p_incident jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver      public.drivers := private.current_driver();
  v_trip        public.trips;
  v_known       public.incidents;
  v_id          uuid;
  v_inspection  uuid;
  v_vehicle     public.vehicles;
  v_type        text := p_incident ->> 'type';
  v_severity    text := p_incident ->> 'severity';
  v_description text := left(trim(coalesce(p_incident ->> 'description', '')), 2000);
  v_location    text := left(trim(coalesce(p_incident ->> 'location', '')), 200);
  v_stops       boolean := coalesce((p_incident ->> 'stopsTrip')::boolean, false);
  v_photos      text[] := private.photo_names(p_incident -> 'photoFileNames', 10);
  v_at          timestamptz;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  v_id := (p_incident ->> 'id')::uuid;
  if v_id is null then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;
  -- Two copies of the same report wait for each other.
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  select * into v_known from public.incidents where id = v_id;
  if v_known.id is not null then
    if v_known.driver_id is distinct from v_driver.id then
      return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
    end if;
    return jsonb_build_object('result', 'duplicate', 'receivedFiles', to_jsonb(v_known.received_files));
  end if;
  if not private.org_writable(v_driver.organization_id) then
    return jsonb_build_object('result', 'retryable', 'code', 'companyReadOnly');
  end if;
  if v_type is null or v_type not in ('breakdown', 'accident', 'delay', 'cargoDamage', 'theft', 'roadObstruction', 'safetyIssue', 'other')
     or v_severity is null or v_severity not in ('low', 'medium', 'high', 'critical')
     or v_description = '' or v_photos is null then
    return jsonb_build_object('result', 'rejected', 'code', 'incidentInvalid');
  end if;

  v_trip := private.driver_record_trip(v_driver, (p_incident ->> 'tripId')::uuid);
  select * into v_vehicle from public.vehicles v
   where v.organization_id = v_driver.organization_id
     and v.id = coalesce((p_incident ->> 'vehicleId')::uuid, v_trip.vehicle_id);
  v_inspection := (p_incident ->> 'inspectionId')::uuid;
  -- A wrong clock cannot put it in the future, or long ago.
  v_at := greatest(least(coalesce((p_incident ->> 'occurredAt')::timestamptz, now()), now()), now() - interval '60 days');

  insert into public.incidents (
    id, organization_id, trip_id, vehicle_id, driver_id, type, severity, description, immediate_action,
    location, occurred_at, stops_trip, source, inspection_id, photo_file_names)
  values (
    v_id, v_driver.organization_id, v_trip.id, v_vehicle.id, v_driver.id, v_type, v_severity, v_description,
    left(trim(coalesce(p_incident ->> 'immediateAction', '')), 1000),
    v_location, v_at, v_stops, case when v_inspection is null then 'driver' else 'inspection' end, v_inspection, v_photos);

  if v_trip.id is not null and v_inspection is null and not v_stops then
    -- One that stops the truck, and a failed inspection, are in the timeline as a step of the trip.
    insert into public.trip_events (organization_id, trip_id, occurred_at, type, location, note, driver_action)
    values (v_trip.organization_id, v_trip.id, v_at, 'note', v_location, left(v_description, 1000), 'incident');
  end if;

  insert into public.notifications (organization_id, category, severity, title_key, message_key, params, link, dedupe_key)
  values (
    v_driver.organization_id, 'system', case when v_severity in ('high', 'critical') then 'critical' else 'warning' end,
    'notifications.messages.incidentReported.title', 'notifications.messages.incidentReported.body',
    jsonb_build_object('driver', trim(v_driver.first_name || ' ' || v_driver.last_name), 'vehicle', coalesce(v_vehicle.plate_number, '—'),
                       'description', left(v_description, 300)),
    jsonb_build_array('/incidents', v_id::text),
    'incident:' || v_id
  )
  on conflict (organization_id, dedupe_key) do nothing;
  return jsonb_build_object('result', 'accepted', 'receivedFiles', '[]'::jsonb);
end;
$$;
revoke all on function public.driver_submit_incident(jsonb) from public, anon;
grant execute on function public.driver_submit_incident(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- One inspection, as the driver submitted it.
--   p_inspection: { id, tripId?, vehicleId, trailerId?, type?, startedAt, submittedAt, odometerKm,
--                   items: [{ code, category, safetyCritical, result, notes?, photoFileNames? }],
--                   generalNotes?, incidentId? }
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_submit_inspection(p_inspection jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver    public.drivers := private.current_driver();
  v_trip      public.trips;
  v_known     public.inspections;
  v_id        uuid;
  v_vehicle   public.vehicles;
  v_trailer   uuid;
  v_type      text := coalesce(p_inspection ->> 'type', 'preTrip');
  v_odometer  numeric;
  v_item      jsonb;
  v_items     jsonb := '[]'::jsonb;
  v_names     text[];
  v_photos    text[] := '{}';
  v_critical  boolean := false;
  v_defects   integer := 0;
  v_started   timestamptz;
  v_submitted timestamptz;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  v_id := (p_inspection ->> 'id')::uuid;
  if v_id is null then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_id::text, 0));
  select * into v_known from public.inspections where id = v_id;
  if v_known.id is not null then
    if v_known.driver_id is distinct from v_driver.id then
      return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
    end if;
    return jsonb_build_object('result', 'duplicate', 'receivedFiles', to_jsonb(v_known.received_files));
  end if;
  if not private.org_writable(v_driver.organization_id) then
    return jsonb_build_object('result', 'retryable', 'code', 'companyReadOnly');
  end if;

  v_odometer := (p_inspection ->> 'odometerKm')::numeric;
  if v_odometer is null or v_odometer < 0 or v_odometer > 9999999 then
    return jsonb_build_object('result', 'rejected', 'code', 'odometerInvalid');
  end if;
  if v_type not in ('preTrip', 'postTrip') or coalesce(jsonb_typeof(p_inspection -> 'items'), '') <> 'array' then
    return jsonb_build_object('result', 'rejected', 'code', 'inspectionInvalid');
  end if;
  if jsonb_array_length(p_inspection -> 'items') not between 1 and 100 then
    return jsonb_build_object('result', 'rejected', 'code', 'inspectionInvalid');
  end if;
  for v_item in select value from jsonb_array_elements(p_inspection -> 'items') loop
    v_names := private.photo_names(v_item -> 'photoFileNames', 10);
    if coalesce(v_item ->> 'code', '') !~ '^[A-Za-z0-9_-]{1,60}$' or coalesce(v_item ->> 'category', '') !~ '^[A-Za-z0-9_-]{1,60}$'
       or coalesce(v_item ->> 'result', '') not in ('pass', 'fail', 'na') or v_names is null then
      return jsonb_build_object('result', 'rejected', 'code', 'inspectionInvalid');
    end if;
    if v_item ->> 'result' = 'fail' then
      v_defects := v_defects + 1;
      v_critical := v_critical or coalesce((v_item ->> 'safetyCritical')::boolean, false);
    end if;
    v_photos := v_photos || v_names;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'code', v_item ->> 'code', 'category', v_item ->> 'category',
      'safetyCritical', coalesce((v_item ->> 'safetyCritical')::boolean, false),
      'result', v_item ->> 'result', 'notes', left(trim(coalesce(v_item ->> 'notes', '')), 1000),
      'photoFileNames', to_jsonb(v_names)));
  end loop;

  v_trip := private.driver_record_trip(v_driver, (p_inspection ->> 'tripId')::uuid);
  select * into v_vehicle from public.vehicles v
   where v.organization_id = v_driver.organization_id and v.id = (p_inspection ->> 'vehicleId')::uuid;
  if v_vehicle.id is null then
    return jsonb_build_object('result', 'rejected', 'code', 'inspectionInvalid');
  end if;
  select tl.id into v_trailer from public.trailers tl
   where tl.organization_id = v_driver.organization_id and tl.id = (p_inspection ->> 'trailerId')::uuid;

  v_submitted := greatest(least(coalesce((p_inspection ->> 'submittedAt')::timestamptz, now()), now()), now() - interval '60 days');
  v_started := least(coalesce((p_inspection ->> 'startedAt')::timestamptz, v_submitted), v_submitted);

  insert into public.inspections (
    id, organization_id, trip_id, vehicle_id, trailer_id, driver_id, type, started_at, submitted_at, odometer_km,
    items, general_notes, has_safety_critical_failure, incident_id, photo_file_names)
  values (
    v_id, v_driver.organization_id, v_trip.id, v_vehicle.id, v_trailer, v_driver.id, v_type, v_started, v_submitted,
    round(v_odometer)::integer, v_items, left(trim(coalesce(p_inspection ->> 'generalNotes', '')), 2000),
    v_critical, (p_inspection ->> 'incidentId')::uuid, v_photos);

  -- As for fuel: a believable reading moves the truck's odometer forward.
  update public.vehicles set odometer_km = round(v_odometer)::integer
   where id = v_vehicle.id and round(v_odometer) > odometer_km and (odometer_km = 0 or round(v_odometer) <= odometer_km + 10000);

  if not v_critical and v_type = 'preTrip' and v_trip.driver_id = v_driver.id and v_trip.vehicle_id = v_vehicle.id then
    -- The defect was put right and the truck inspected again: nothing holds the trip back.
    perform set_config('app.driver_operation', 'on', true);
    update public.trips set driver_block = null, driver_block_at = null
     where id = v_trip.id and driver_block = 'inspection' and driver_block_at <= v_submitted;
    perform set_config('app.driver_operation', 'off', true);
  end if;

  if v_defects > 0 and not v_critical then
    -- A critical one comes with an incident, which tells the office already.
    insert into public.notifications (organization_id, category, severity, title_key, message_key, params, link, dedupe_key)
    values (
      v_driver.organization_id, 'system', 'warning',
      'notifications.messages.inspectionDefects.title', 'notifications.messages.inspectionDefects.body',
      jsonb_build_object('driver', trim(v_driver.first_name || ' ' || v_driver.last_name), 'vehicle', v_vehicle.plate_number, 'count', v_defects),
      case when v_trip.id is null then jsonb_build_array('/vehicles', v_vehicle.id::text) else jsonb_build_array('/trips', v_trip.id::text) end,
      'inspection:' || v_id
    )
    on conflict (organization_id, dedupe_key) do nothing;
  end if;
  return jsonb_build_object('result', 'accepted', 'receivedFiles', '[]'::jsonb);
end;
$$;
revoke all on function public.driver_submit_inspection(jsonb) from public, anon;
grant execute on function public.driver_submit_inspection(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Photos: `{organization_id}/incidents|inspections/{id}/{file}` in the bucket `files`.
-- ---------------------------------------------------------------------------------------------
create or replace function private.driver_owns_report_file(p_name text, p_adding boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
  v_kind   text := split_part(p_name, '/', 2);
begin
  if v_driver.id is null or v_kind not in ('incidents', 'inspections') or split_part(p_name, '/', 5) <> '' then
    return false;
  end if;
  return exists (
    select 1
      from (select i.organization_id, i.photo_file_names from public.incidents i
             where v_kind = 'incidents' and i.driver_id = v_driver.id and i.id::text = split_part(p_name, '/', 3)
            union all
            select n.organization_id, n.photo_file_names from public.inspections n
             where v_kind = 'inspections' and n.driver_id = v_driver.id and n.id::text = split_part(p_name, '/', 3)) report
     where report.organization_id = private.file_org(p_name)
       and (not p_adding
            or (private.org_writable(report.organization_id) and split_part(p_name, '/', 4) = any (report.photo_file_names))));
end;
$$;
revoke all on function private.driver_owns_report_file(text, boolean) from public;
grant execute on function private.driver_owns_report_file(text, boolean) to authenticated;

create policy files_driver_report_select on storage.objects for select to authenticated
  using (bucket_id = 'files' and (select private.driver_owns_report_file(name, false)));
create policy files_driver_report_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (select private.driver_owns_report_file(name, true)));

-- Which of the named photos are really stored.
create or replace function private.stored_files(p_folder text, p_names text[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(file.name order by file.position), '{}')
    from unnest(p_names) with ordinality file(name, position)
   where exists (select 1 from storage.objects o where o.bucket_id = 'files' and o.name = p_folder || '/' || file.name);
$$;
revoke all on function private.stored_files(text, text[]) from public;

-- p_kind: 'incidents' | 'inspections'
create or replace function public.driver_confirm_report_files(p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver   public.drivers := private.current_driver();
  v_received text[];
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  if p_kind = 'incidents' then
    update public.incidents i
       set received_files = private.stored_files(i.organization_id || '/incidents/' || i.id, i.photo_file_names)
     where i.id = p_id and i.driver_id = v_driver.id
    returning i.received_files into v_received;
  elsif p_kind = 'inspections' then
    update public.inspections n
       set received_files = private.stored_files(n.organization_id || '/inspections/' || n.id, n.photo_file_names)
     where n.id = p_id and n.driver_id = v_driver.id
    returning n.received_files into v_received;
  end if;
  if v_received is null then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;
  return jsonb_build_object('result', 'accepted', 'receivedFiles', to_jsonb(v_received));
end;
$$;
revoke all on function public.driver_confirm_report_files(text, uuid) from public, anon;
grant execute on function public.driver_confirm_report_files(text, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- What the driver recorded, newest first: the last 180 days, and every incident still open.
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_incidents()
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
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id, 'reference', i.reference, 'tripId', i.trip_id, 'vehicleId', i.vehicle_id,
      'type', i.type, 'severity', i.severity, 'description', i.description, 'immediateAction', i.immediate_action,
      'location', i.location, 'occurredAt', i.occurred_at, 'stopsTrip', i.stops_trip,
      'source', i.source, 'inspectionId', i.inspection_id,
      'photoFileNames', i.photo_file_names, 'receivedFiles', i.received_files,
      'status', i.status, 'response', i.response, 'acknowledgedAt', i.acknowledged_at, 'resolvedAt', i.resolved_at,
      'createdAt', i.created_at, 'updatedAt', i.updated_at
    ) order by i.occurred_at desc), '[]'::jsonb)
    from public.incidents i
    where i.driver_id = v_driver.id and (i.status <> 'resolved' or i.occurred_at > now() - interval '180 days')
  );
end;
$$;
revoke all on function public.driver_incidents() from public, anon;
grant execute on function public.driver_incidents() to authenticated;

create or replace function public.driver_inspections()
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
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', n.id, 'tripId', n.trip_id, 'vehicleId', n.vehicle_id, 'trailerId', n.trailer_id, 'type', n.type,
      'startedAt', n.started_at, 'submittedAt', n.submitted_at, 'odometerKm', n.odometer_km, 'items', n.items,
      'generalNotes', n.general_notes, 'hasSafetyCriticalFailure', n.has_safety_critical_failure,
      'incidentId', n.incident_id, 'receivedFiles', n.received_files, 'createdAt', n.created_at
    ) order by n.submitted_at desc), '[]'::jsonb)
    from public.inspections n
    where n.driver_id = v_driver.id and n.submitted_at > now() - interval '180 days'
  );
end;
$$;
revoke all on function public.driver_inspections() from public, anon;
grant execute on function public.driver_inspections() to authenticated;
