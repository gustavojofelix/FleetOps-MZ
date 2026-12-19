-- Location sharing from the Driver app.
--
--   * The driver turns it on for one trip. The phone then sends a position every few minutes while
--     the app is open; without a connection they wait on the phone and arrive later.
--   * Only positions between departure and arrival are kept, and only of the trip's own driver.
--     Anything else is dropped here, whatever the phone sends: off duty, nobody is followed.
--   * The company's members read them; nobody but the driver's phone writes them.
--   * They are deleted after 90 days.

-- ---------------------------------------------------------------------------------------------
-- Positions
-- ---------------------------------------------------------------------------------------------
create table public.trip_positions (
  id               uuid primary key,                    -- chosen by the phone, to recognise a repeat
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  trip_id          uuid not null,
  driver_id        uuid not null,
  latitude         double precision not null check (latitude between -90 and 90),
  longitude        double precision not null check (longitude between -180 and 180),
  accuracy_m       integer not null check (accuracy_m >= 0),
  speed_kmh        integer check (speed_kmh between 0 and 300),
  heading_deg      integer check (heading_deg between 0 and 360),
  recorded_at      timestamptz not null,                -- when the phone was there
  created_at       timestamptz not null default now(),  -- when it arrived here
  foreign key (organization_id, trip_id)   references public.trips   (organization_id, id) on delete cascade,
  foreign key (organization_id, driver_id) references public.drivers (organization_id, id) on delete cascade
);
create index trip_positions_trip_idx on public.trip_positions (organization_id, trip_id, recorded_at desc);
create index trip_positions_driver_idx on public.trip_positions (organization_id, driver_id);

alter table public.trip_positions enable row level security;
revoke all on public.trip_positions from anon, authenticated;
grant select on public.trip_positions to authenticated;
create policy trip_positions_select on public.trip_positions for select to authenticated
  using ((select private.is_member(organization_id)));

-- The last one of each trip, for the map. Reads with the rights of whoever asks.
create view public.trip_last_positions with (security_invoker = true) as
  select distinct on (p.organization_id, p.trip_id) p.*
    from public.trip_positions p
   order by p.organization_id, p.trip_id, p.recorded_at desc;
revoke all on public.trip_last_positions from anon, authenticated;
grant select on public.trip_last_positions to authenticated;

-- ---------------------------------------------------------------------------------------------
-- One position.
--   p_position: { id, tripId, latitude, longitude, accuracyM, speedKmh?, headingDeg?, fixedAt, recordedAt }
--               fixedAt: when the GPS gave it; recordedAt: when the app noted it (a moment later).
--   answer:     { result: 'accepted' | 'duplicate' | 'rejected' | 'retryable', code? }
-- One that is not kept is "accepted" with the code "notKept": the phone is done with it, and there
-- is nothing the driver should do about it.
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_submit_position(p_position jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver    public.drivers := private.current_driver();
  v_trip      public.trips;
  v_id        uuid;
  v_latitude  double precision;
  v_longitude double precision;
  v_accuracy  double precision;
  v_speed     double precision;
  v_heading   double precision;
  v_noted     timestamptz;
  v_at        timestamptz;
  v_until     timestamptz;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  v_id := (p_position ->> 'id')::uuid;
  v_latitude := (p_position ->> 'latitude')::double precision;
  v_longitude := (p_position ->> 'longitude')::double precision;
  v_accuracy := (p_position ->> 'accuracyM')::double precision;
  -- "is not true": a missing number is refused too.
  if v_id is null
     or (v_latitude between -90 and 90) is not true
     or (v_longitude between -180 and 180) is not true
     or (v_accuracy between 0 and 1000000) is not true then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;
  if exists (select 1 from public.trip_positions p where p.id = v_id) then
    return jsonb_build_object('result', 'duplicate');
  end if;
  if not private.org_writable(v_driver.organization_id) then
    return jsonb_build_object('result', 'retryable', 'code', 'companyReadOnly');
  end if;

  select * into v_trip from public.trips t
   where t.id = (p_position ->> 'tripId')::uuid
     and t.organization_id = v_driver.organization_id
     and t.driver_id = v_driver.id;
  -- On the road: from the departure to the arrival, which the driver or dispatch recorded.
  v_until := case
    when v_trip.status in ('in_transit', 'delayed') then case when v_trip.driver_step = 'arrived' then v_trip.driver_step_at else now() end
    when v_trip.status in ('delivered', 'completed') then v_trip.actual_arrival
  end;
  -- A wrong clock cannot put it in the future.
  v_noted := least(coalesce((p_position ->> 'recordedAt')::timestamptz, now()), now());
  if v_trip.id is null or (v_noted between v_trip.actual_departure and v_until) is not true then
    return jsonb_build_object('result', 'accepted', 'code', 'notKept');
  end if;
  v_at := greatest(least(coalesce((p_position ->> 'fixedAt')::timestamptz, v_noted), v_noted), v_trip.actual_departure);

  -- Optional: what makes no sense is left out.
  v_speed := (p_position ->> 'speedKmh')::double precision;
  v_heading := (p_position ->> 'headingDeg')::double precision;
  insert into public.trip_positions (
    id, organization_id, trip_id, driver_id, latitude, longitude, accuracy_m, speed_kmh, heading_deg, recorded_at)
  values (
    v_id, v_trip.organization_id, v_trip.id, v_driver.id, v_latitude, v_longitude, round(v_accuracy)::integer,
    case when v_speed between 0 and 300 then round(v_speed)::integer end,
    case when v_heading between 0 and 360 then round(v_heading)::integer end,
    v_at)
  on conflict (id) do nothing;
  return jsonb_build_object('result', case when found then 'accepted' else 'duplicate' end);
end;
$$;
revoke all on function public.driver_submit_position(jsonb) from public, anon;
grant execute on function public.driver_submit_position(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Retention: the same as in 20261218090000, plus the positions.
-- ---------------------------------------------------------------------------------------------
create or replace function private.run_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_errors        integer;
  v_notifications integer;
  v_driver        integer;
  v_devices       integer;
  v_positions     integer;
begin
  delete from public.client_errors e where e.occurred_at < now() - interval '90 days';
  get diagnostics v_errors = row_count;
  delete from public.notifications n where n.created_at < now() - interval '180 days';
  get diagnostics v_notifications = row_count;
  delete from private.driver_notifications n where n.created_at < now() - interval '180 days';
  get diagnostics v_driver = row_count;
  delete from private.driver_devices d where d.updated_at < now() - interval '90 days';
  get diagnostics v_devices = row_count;
  delete from public.trip_positions p where p.recorded_at < now() - interval '90 days';
  get diagnostics v_positions = row_count;
  return jsonb_build_object('client_errors', v_errors, 'notifications', v_notifications,
                            'driver_notifications', v_driver, 'driver_devices', v_devices,
                            'trip_positions', v_positions);
end;
$$;
revoke all on function private.run_retention() from public;
