-- FleetOps MZ — proof of delivery recorded by the driver in the FleetOps Driver app.
--
-- Model:
--   * `deliveries` keeps what happened at the destination: received in full or in part, by whom,
--     signed, with photos; or not delivered, and why. A trip can have several failed attempts but
--     only one delivery that was received.
--   * The proof does not change the trip: the status follows from the step "deliver" of
--     `driver_apply_operation()`. The two arrive separately, in either order.
--   * The record first, then its files. It names the files that belong to it; only those can be
--     uploaded, once, and the office sees each one from the moment it is stored.
--   * It is evidence: nobody changes or deletes it, neither the driver nor the office.

create table public.deliveries (
  id                   uuid primary key,          -- chosen by the phone, to recognise a repeat
  organization_id      uuid not null,
  trip_id              uuid not null,
  driver_id            uuid,
  outcome              text not null check (outcome in ('full', 'partial', 'failed')),
  failure_reason       text check (failure_reason in ('receiverAbsent', 'refusedByReceiver', 'wrongAddress', 'siteClosed', 'documentationIssue', 'other')),
  receiver_name        text not null default '',
  receiver_role        text not null default '',
  notes                text not null default '',
  location             text not null default '',
  delivered_at         timestamptz not null,
  signature_file_name  text,
  photo_file_names     text[] not null default '{}',
  received_files       text[] not null default '{}',   -- which of them are stored already
  created_at           timestamptz not null default now(),
  check ((outcome = 'failed') = (failure_reason is not null)),
  foreign key (organization_id, trip_id) references public.trips (organization_id, id) on delete cascade,
  foreign key (organization_id, driver_id) references public.drivers (organization_id, id) on delete set null (driver_id)
);
create index deliveries_trip_idx on public.deliveries (organization_id, trip_id);
create index deliveries_driver_idx on public.deliveries (driver_id);
create unique index deliveries_one_received_per_trip on public.deliveries (trip_id) where outcome <> 'failed';

alter table public.deliveries enable row level security;
revoke all on public.deliveries from anon, authenticated;
grant select on public.deliveries to authenticated;
create policy deliveries_select on public.deliveries for select to authenticated
  using ((select private.is_member(organization_id)));

-- A failed attempt is a moment of the trip too.
alter table public.trip_events drop constraint trip_events_driver_action_check;
alter table public.trip_events add constraint trip_events_driver_action_check
  check (driver_action in ('accept', 'decline', 'ready', 'depart', 'delay', 'resume', 'arrive', 'deliver', 'deliver_failed', 'complete'));

-- ---------------------------------------------------------------------------------------------
-- One delivery, or one failed attempt.
--   p_delivery: { id, tripId, outcome, failureReason?, receiverName?, receiverRole?, notes?,
--                 location?, deliveredAt, signatureFileName?, photoFileNames? }
--   answer:     { result: 'accepted' | 'duplicate' | 'conflict' | 'rejected' | 'retryable', code?,
--                 receivedFiles? }
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_submit_delivery(p_delivery jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver     public.drivers := private.current_driver();
  v_trip       public.trips;
  v_known      public.deliveries;
  v_id         uuid;
  v_outcome    text := p_delivery ->> 'outcome';
  v_reason     text := p_delivery ->> 'failureReason';
  v_receiver   text := left(trim(coalesce(p_delivery ->> 'receiverName', '')), 120);
  v_notes      text := left(trim(coalesce(p_delivery ->> 'notes', '')), 1000);
  v_location   text := left(trim(coalesce(p_delivery ->> 'location', '')), 200);
  v_signature  text := p_delivery ->> 'signatureFileName';
  v_photos     text[];
  v_at         timestamptz;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  v_id := (p_delivery ->> 'id')::uuid;
  if v_id is null then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;

  -- The lock makes two copies of the same delivery wait for each other.
  select * into v_trip from public.trips t
   where t.id = (p_delivery ->> 'tripId')::uuid and t.organization_id = v_driver.organization_id
   for update;
  select * into v_known from public.deliveries where id = v_id;
  if v_known.id is not null then
    if v_known.driver_id is distinct from v_driver.id then
      return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
    end if;
    return jsonb_build_object('result', 'duplicate', 'receivedFiles', to_jsonb(v_known.received_files));
  end if;
  -- Also a trip the driver worked on before dispatch gave it to someone else or cancelled it:
  -- the goods were handed over (or not) all the same.
  if v_trip.id is null or (v_trip.driver_id <> v_driver.id
     and not exists (select 1 from private.driver_operations o where o.trip_id = v_trip.id and o.driver_id = v_driver.id)) then
    return jsonb_build_object('result', 'conflict', 'code', 'tripNotAssigned');
  end if;
  if not private.org_writable(v_trip.organization_id) then
    return jsonb_build_object('result', 'retryable', 'code', 'companyReadOnly');
  end if;

  select coalesce(array_agg(photo.name order by photo.position), '{}') into v_photos
    from jsonb_array_elements_text(coalesce(nullif(p_delivery -> 'photoFileNames', 'null'::jsonb), '[]'::jsonb)) with ordinality photo(name, position);
  if v_outcome is null or v_outcome not in ('full', 'partial', 'failed')
     or (v_outcome = 'failed' and (v_reason is null or v_reason not in ('receiverAbsent', 'refusedByReceiver', 'wrongAddress', 'siteClosed', 'documentationIssue', 'other')))
     or (v_outcome <> 'failed' and v_receiver = '')
     or v_signature !~ '^signature-[A-Za-z0-9._-]{1,100}$'
     or cardinality(v_photos) > 10
     or exists (select 1 from unnest(v_photos) photo where photo is null or photo !~ '^photo-[A-Za-z0-9._-]{1,100}$') then
    return jsonb_build_object('result', 'rejected', 'code', 'deliveryInvalid');
  end if;
  if v_outcome <> 'failed' and exists (select 1 from public.deliveries d where d.trip_id = v_trip.id and d.outcome <> 'failed') then
    return jsonb_build_object('result', 'conflict', 'code', 'deliveryExists');
  end if;

  -- As for the steps of a trip: a wrong clock cannot put it in the future or before the trip.
  v_at := least(coalesce((p_delivery ->> 'deliveredAt')::timestamptz, now()), now());
  v_at := greatest(v_at, v_trip.created_at, v_trip.actual_departure);

  insert into public.deliveries (
    id, organization_id, trip_id, driver_id, outcome, failure_reason, receiver_name, receiver_role,
    notes, location, delivered_at, signature_file_name, photo_file_names)
  values (
    v_id, v_trip.organization_id, v_trip.id, v_driver.id, v_outcome, case when v_outcome = 'failed' then v_reason end,
    v_receiver, left(trim(coalesce(p_delivery ->> 'receiverRole', '')), 120),
    v_notes, v_location, v_at, v_signature, v_photos);

  if v_outcome = 'failed' then
    -- The trip stays where it is; the timeline shows the attempt.
    insert into public.trip_events (organization_id, trip_id, occurred_at, type, location, note, driver_action)
    values (v_trip.organization_id, v_trip.id, v_at, 'note',
            coalesce(nullif(v_location, ''), v_trip.destination ->> 'city', ''), v_notes, 'deliver_failed');
  end if;
  if v_outcome <> 'full' then
    -- The driver is waiting for instructions, or the customer is missing goods.
    insert into public.notifications (organization_id, category, severity, title_key, message_key, params, link, dedupe_key)
    values (
      v_trip.organization_id, 'system', 'warning',
      case v_outcome when 'failed' then 'notifications.messages.deliveryFailed.title' else 'notifications.messages.deliveryPartial.title' end,
      case v_outcome when 'failed' then 'notifications.messages.deliveryFailed.body' else 'notifications.messages.deliveryPartial.body' end,
      jsonb_build_object('trip', v_trip.reference, 'driver', trim(v_driver.first_name || ' ' || v_driver.last_name), 'reason', v_notes),
      jsonb_build_array('/trips', v_trip.id::text),
      'delivery:' || v_id
    )
    on conflict (organization_id, dedupe_key) do nothing;
  end if;
  return jsonb_build_object('result', 'accepted', 'receivedFiles', '[]'::jsonb);
end;
$$;
revoke all on function public.driver_submit_delivery(jsonb) from public, anon;
grant execute on function public.driver_submit_delivery(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Signature and photos: `{organization_id}/deliveries/{delivery_id}/{file}` in the bucket `files`.
-- Members read them like every file of their company; `can_write_file()` lets no member write here.
-- ---------------------------------------------------------------------------------------------
create or replace function private.driver_owns_delivery_file(p_name text, p_adding boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
begin
  if v_driver.id is null or split_part(p_name, '/', 2) <> 'deliveries' then
    return false;
  end if;
  return exists (
    select 1 from public.deliveries d
     where d.driver_id = v_driver.id
       and d.organization_id = private.file_org(p_name)
       and d.id::text = split_part(p_name, '/', 3)
       and split_part(p_name, '/', 5) = ''
       and (not p_adding
            or (private.org_writable(d.organization_id)
                and (split_part(p_name, '/', 4) = d.signature_file_name or split_part(p_name, '/', 4) = any (d.photo_file_names)))));
end;
$$;
revoke all on function private.driver_owns_delivery_file(text, boolean) from public;
grant execute on function private.driver_owns_delivery_file(text, boolean) to authenticated;

create policy files_driver_delivery_select on storage.objects for select to authenticated
  using (bucket_id = 'files' and (select private.driver_owns_delivery_file(name, false)));
create policy files_driver_delivery_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (select private.driver_owns_delivery_file(name, true)));

-- Files arrived: the office sees the ones that are really stored.
create or replace function public.driver_confirm_delivery_files(p_id uuid)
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
  update public.deliveries d
     set received_files = (
       select coalesce(array_agg(file.name order by file.position), '{}')
         from unnest(array_remove(array_prepend(d.signature_file_name, d.photo_file_names), null)) with ordinality file(name, position)
        where exists (select 1 from storage.objects o
                       where o.bucket_id = 'files' and o.name = d.organization_id || '/deliveries/' || d.id || '/' || file.name))
   where d.id = p_id and d.driver_id = v_driver.id
  returning d.received_files into v_received;
  if not found then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;
  return jsonb_build_object('result', 'accepted', 'receivedFiles', to_jsonb(v_received));
end;
$$;
revoke all on function public.driver_confirm_delivery_files(uuid) from public, anon;
grant execute on function public.driver_confirm_delivery_files(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- What the driver recorded, newest first: as far back as driver_trips() goes.
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_deliveries()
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
      'id', d.id, 'tripId', d.trip_id, 'outcome', d.outcome, 'failureReason', d.failure_reason,
      'receiverName', d.receiver_name, 'receiverRole', d.receiver_role, 'notes', d.notes,
      'location', d.location, 'deliveredAt', d.delivered_at,
      'signatureFileName', d.signature_file_name, 'photoFileNames', d.photo_file_names,
      'receivedFiles', d.received_files, 'createdAt', d.created_at
    ) order by d.delivered_at desc), '[]'::jsonb)
    from public.deliveries d
    join public.trips t on t.organization_id = d.organization_id and t.id = d.trip_id
    where d.driver_id = v_driver.id
      and (t.status not in ('completed', 'cancelled') or d.delivered_at > now() - interval '180 days')
  );
end;
$$;
revoke all on function public.driver_deliveries() from public, anon;
grant execute on function public.driver_deliveries() to authenticated;
