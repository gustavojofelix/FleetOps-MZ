-- Documents and notifications for the Driver app.
--
--   * The driver reads the company's documents that concern them: their own, those of the truck and
--     trailer they use, and those of their trips (`driver_documents()`), and opens the files.
--   * What happens in the office reaches the driver as a notification (`driver_inbox()`): a trip
--     given, changed, cancelled or taken away, an expense approved or rejected, an answer to an
--     incident, a missing proof of delivery, a document about to expire.
--   * Phones that allow it also get it as a push message. The edge function `driver-push` sends
--     them; the database calls it when its address and secret are in the Vault. Without that, or
--     without a phone registered, notifications simply wait in the app.

-- ---------------------------------------------------------------------------------------------
-- Documents
-- ---------------------------------------------------------------------------------------------
-- Contracts and the customer's documents are the company's business, not the driver's.
create or replace function private.driver_documents_of(p_driver public.drivers)
returns setof public.documents
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select t.id, t.vehicle_id, t.trailer_id, t.status in ('planned', 'preparing', 'in_transit', 'delayed') as open
      from public.trips t
     where t.organization_id = p_driver.organization_id
       and t.driver_id = p_driver.id
       -- The same trips as `driver_trips()`.
       and (t.status not in ('completed', 'cancelled') or t.planned_departure > now() - interval '180 days')
  )
  select d.*
    from public.documents d
   where d.organization_id = p_driver.organization_id
     and d.type <> 'contract'
     and case d.entity_type
           when 'driver'  then d.entity_id = p_driver.id
           when 'trip'    then exists (select 1 from mine where mine.id = d.entity_id)
           when 'vehicle' then d.entity_id = p_driver.assigned_vehicle_id
                               or exists (select 1 from mine where mine.open and mine.vehicle_id = d.entity_id)
           when 'trailer' then exists (select 1 from mine where mine.open and mine.trailer_id = d.entity_id)
                               or exists (select 1 from public.vehicles v
                                           where v.organization_id = p_driver.organization_id
                                             and v.id = p_driver.assigned_vehicle_id
                                             and v.linked_trailer_id = d.entity_id)
           else false
         end;
$$;
revoke all on function private.driver_documents_of(public.drivers) from public;

-- The file of a document as it is stored: the web application simplifies the name ("condução" is
-- kept as "conducao"), so the one in the record does not always find it. A document has one file.
create or replace function private.document_file(p_document public.documents)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(o.name, '/', 4)
    from storage.objects o
   where p_document.file_name is not null
     and o.bucket_id = 'files'
     and o.name collate "C" >= p_document.organization_id || '/documents/' || p_document.id || '/'
     and o.name collate "C" <  p_document.organization_id || '/documents/' || p_document.id || '0'   -- what follows '/'
     and split_part(o.name, '/', 4) !~ '^\.'
   order by o.name
   limit 1;
$$;
revoke all on function private.document_file(public.documents) from public;

-- The notes are the office's and are not sent.
create or replace function public.driver_documents()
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
      'id', d.id,
      'reference', d.reference,
      'type', d.type,
      'title', d.title,
      'entityType', d.entity_type,
      'entityId', d.entity_id,
      'entityLabel', case d.entity_type
        when 'vehicle' then (select v.plate_number from public.vehicles v where v.id = d.entity_id)
        when 'trailer' then (select tl.plate_number from public.trailers tl where tl.id = d.entity_id)
        when 'trip'    then (select t.reference from public.trips t where t.id = d.entity_id)
      end,
      'issuer', nullif(d.issuer, ''),
      'issueDate', d.issue_date,
      'expiryDate', d.expiry_date,
      'fileName', private.document_file(d),
      'fileSizeKb', d.file_size_kb,
      'updatedAt', d.updated_at) order by d.expiry_date nulls last, d.title), '[]'::jsonb)
    from private.driver_documents_of(v_driver) d
  );
end;
$$;
revoke all on function public.driver_documents() from public, anon;
grant execute on function public.driver_documents() to authenticated;

-- The file of exactly those documents: `{organization_id}/documents/{id}/{file}`.
create or replace function private.driver_reads_document_file(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
begin
  if v_driver.id is null or split_part(p_name, '/', 2) <> 'documents'
     or private.file_org(p_name) is distinct from v_driver.organization_id then
    return false;
  end if;
  return exists (
    select 1 from private.driver_documents_of(v_driver) d
     where d.id::text = split_part(p_name, '/', 3)
       and split_part(p_name, '/', 4) = private.document_file(d)
       and split_part(p_name, '/', 5) = '');
end;
$$;
revoke all on function private.driver_reads_document_file(text) from public;
grant execute on function private.driver_reads_document_file(text) to authenticated;

create policy files_driver_document_select on storage.objects for select to authenticated
  using (bucket_id = 'files' and (select private.driver_reads_document_file(name)));

-- ---------------------------------------------------------------------------------------------
-- Notifications of a driver. Not reachable by the API: the functions below are the only way in.
-- ---------------------------------------------------------------------------------------------
create table private.driver_notifications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  driver_id        uuid not null,
  type             text not null check (type in (
                     'tripAssigned', 'tripScheduleChanged', 'tripUpdated', 'tripCancelled', 'tripRemoved',
                     'deliveryEvidenceRequired', 'expenseApproved', 'expenseRejected', 'incidentFollowUp',
                     'documentExpiring', 'documentExpired')),
  params           jsonb not null default '{}'::jsonb,   -- what the text of the app names
  priority         text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  entity_type      text not null check (entity_type in ('trip', 'expense', 'incident', 'document')),
  entity_id        uuid not null,
  dedupe_key       text,                                 -- facts told once; null: every time
  created_at       timestamptz not null default now(),
  read_at          timestamptz,
  pushed_at        timestamptz,
  push_claimed_at  timestamptz,
  push_attempts    smallint not null default 0,
  unique (driver_id, dedupe_key),
  foreign key (organization_id, driver_id) references public.drivers (organization_id, id) on delete cascade
);
create index driver_notifications_driver_idx on private.driver_notifications (driver_id, created_at desc);
create index driver_notifications_entity_idx on private.driver_notifications (entity_id);
create index driver_notifications_unpushed_idx on private.driver_notifications (created_at) where pushed_at is null and read_at is null;
alter table private.driver_notifications enable row level security;
revoke all on private.driver_notifications from public, anon, authenticated;

-- Phones that accept push messages. The token is what the phone's push service knows it by.
create table private.driver_devices (
  token       text primary key check (length(token) between 1 and 2000),
  driver_id   uuid not null references public.drivers (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  platform    text not null check (platform in ('android', 'ios', 'web')),
  language    text not null check (language in ('pt', 'en')),
  created_at  timestamptz not null default now(),   -- earlier notifications are not pushed to it
  updated_at  timestamptz not null default now()
);
create index driver_devices_driver_idx on private.driver_devices (driver_id);
create index driver_devices_user_idx on private.driver_devices (user_id);
alter table private.driver_devices enable row level security;
revoke all on private.driver_devices from public, anon, authenticated;

-- Tells the driver, if they use the app. What they have not read yet about the same thing and of
-- the same kind is replaced: five corrections of a trip are one message.
create or replace function private.notify_driver(
  p_driver_id uuid, p_type text, p_params jsonb, p_priority text, p_entity_type text, p_entity_id uuid, p_dedupe_key text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers;
begin
  select * into v_driver from public.drivers d
   where d.id = p_driver_id and d.user_id is not null and d.status <> 'inactive';
  if not found then
    return;
  end if;
  if p_dedupe_key is null then
    delete from private.driver_notifications n
     where n.driver_id = p_driver_id and n.entity_id = p_entity_id and n.type = p_type and n.read_at is null;
  end if;
  insert into private.driver_notifications (organization_id, driver_id, type, params, priority, entity_type, entity_id, dedupe_key)
  values (v_driver.organization_id, p_driver_id, p_type, jsonb_strip_nulls(p_params), p_priority, p_entity_type, p_entity_id, p_dedupe_key)
  on conflict (driver_id, dedupe_key) do nothing;
end;
$$;
revoke all on function private.notify_driver(uuid, text, jsonb, text, text, uuid, text) from public;

-- ---------------------------------------------------------------------------------------------
-- Trips
-- ---------------------------------------------------------------------------------------------
create or replace function private.notify_driver_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open   constant text[] := array['planned', 'preparing', 'in_transit', 'delayed'];
  v_params jsonb := jsonb_build_object(
    'reference', new.reference, 'origin', new.origin ->> 'city', 'destination', new.destination ->> 'city');
begin
  if coalesce(current_setting('app.driver_operation', true), '') = 'on' then
    return null;   -- the driver did it
  end if;

  if tg_op = 'INSERT' then
    if new.status = any (v_open) then
      perform private.notify_driver(new.driver_id, 'tripAssigned', v_params, 'high', 'trip', new.id);
    end if;
    return null;
  end if;

  if new.driver_id <> old.driver_id then
    -- Whatever they were told and did not read is about a trip that is no longer theirs.
    delete from private.driver_notifications n where n.driver_id = old.driver_id and n.entity_id = new.id and n.read_at is null;
    if old.status = any (v_open) and old.driver_decline_reason is null then
      perform private.notify_driver(old.driver_id, 'tripRemoved', v_params, 'high', 'trip', new.id);
    end if;
    if new.status = any (v_open) then
      perform private.notify_driver(new.driver_id, 'tripAssigned', v_params, 'high', 'trip', new.id);
    end if;
    return null;
  end if;

  if new.status = 'cancelled' then
    if old.status <> 'cancelled' then
      delete from private.driver_notifications n where n.driver_id = new.driver_id and n.entity_id = new.id and n.read_at is null;
      if old.driver_decline_reason is null then
        perform private.notify_driver(new.driver_id, 'tripCancelled', v_params, 'high', 'trip', new.id);
      end if;
    end if;
    return null;
  end if;

  if new.status = 'delivered' and old.status <> 'delivered'
     -- Only when the driver used the app for this trip: otherwise the proof is on paper.
     and exists (select 1 from private.driver_operations o where o.trip_id = new.id and o.driver_id = new.driver_id)
     and not exists (select 1 from public.deliveries d where d.trip_id = new.id and d.outcome <> 'failed') then
    perform private.notify_driver(new.driver_id, 'deliveryEvidenceRequired', v_params, 'normal', 'trip', new.id);
  end if;

  if not (new.status = any (v_open)) then
    return null;
  end if;
  if old.status = 'cancelled' then
    perform private.notify_driver(new.driver_id, 'tripAssigned', v_params, 'high', 'trip', new.id);
    return null;
  end if;
  if (new.planned_departure <> old.planned_departure and new.status in ('planned', 'preparing'))
     or new.planned_arrival <> old.planned_arrival then
    perform private.notify_driver(new.driver_id, 'tripScheduleChanged', v_params, 'high', 'trip', new.id);
  end if;
  if (new.vehicle_id, new.trailer_id, new.customer_id, new.origin, new.destination, new.cargo, new.notes)
     is distinct from (old.vehicle_id, old.trailer_id, old.customer_id, old.origin, old.destination, old.cargo, old.notes) then
    perform private.notify_driver(new.driver_id, 'tripUpdated', v_params, 'normal', 'trip', new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.notify_driver_trip() from public;
create trigger trips_notify_driver after insert or update on public.trips
  for each row execute function private.notify_driver_trip();

-- The proof arrived (it may have waited on the phone): nothing is missing any more.
create or replace function private.settle_delivery_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.driver_notifications n set read_at = now()
   where n.entity_id = new.trip_id and n.type = 'deliveryEvidenceRequired' and n.read_at is null;
  return null;
end;
$$;
revoke all on function private.settle_delivery_notice() from public;
create trigger deliveries_settle_notice after insert on public.deliveries
  for each row when (new.outcome <> 'failed') execute function private.settle_delivery_notice();

-- ---------------------------------------------------------------------------------------------
-- Expenses and incidents
-- ---------------------------------------------------------------------------------------------
create or replace function private.notify_driver_expense()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A decision that was changed or taken back replaces the one the driver has not read.
  delete from private.driver_notifications n where n.entity_id = new.id and n.read_at is null;
  if new.approval_status in ('approved', 'rejected') then
    perform private.notify_driver(
      new.submitted_by_driver_id,
      case new.approval_status when 'approved' then 'expenseApproved' else 'expenseRejected' end,
      jsonb_build_object('supplier', coalesce(nullif(new.vendor, ''), new.reference), 'reference', new.reference),
      case new.approval_status when 'approved' then 'low' else 'normal' end,
      'expense', new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.notify_driver_expense() from public;
create trigger expenses_notify_driver after update of approval_status on public.expenses
  for each row when (new.submitted_by_driver_id is not null and new.approval_status is distinct from old.approval_status)
  execute function private.notify_driver_expense();

create or replace function private.notify_driver_incident()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.response <> old.response and new.response <> '') or (new.status <> old.status and new.status <> 'open') then
    perform private.notify_driver(
      new.driver_id, 'incidentFollowUp', jsonb_build_object('reference', new.reference),
      case when new.stops_trip then 'high' else 'normal' end, 'incident', new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.notify_driver_incident() from public;
create trigger incidents_notify_driver after update of status, response on public.incidents
  for each row when (new.driver_id is not null) execute function private.notify_driver_incident();

-- ---------------------------------------------------------------------------------------------
-- Documents about to expire: looked at once a day, told once per document and date.
-- ---------------------------------------------------------------------------------------------
create or replace function private.generate_driver_notifications(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today   date;
  v_days    integer;
  v_driver  public.drivers;
  v_fact    record;
  v_expired boolean;
begin
  select (now() at time zone o.time_zone)::date, coalesce((o.notification_settings ->> 'documentExpiryDays')::int, 30)
    into v_today, v_days
    from public.organizations o where o.id = p_org;
  for v_driver in
    select * from public.drivers d where d.organization_id = p_org and d.user_id is not null and d.status <> 'inactive'
  loop
    for v_fact in
      select d.id, d.title, d.expiry_date
        from private.driver_documents_of(v_driver) d
       where d.entity_type <> 'trip' and d.expiry_date <= v_today + v_days
    loop
      v_expired := v_fact.expiry_date < v_today;
      perform private.notify_driver(
        v_driver.id, case when v_expired then 'documentExpired' else 'documentExpiring' end,
        jsonb_build_object('document', v_fact.title),
        case when v_expired then 'high' else 'normal' end, 'document', v_fact.id,
        case when v_expired then 'doc_expired:' else 'doc_expiring:' end || v_fact.id || ':' || v_fact.expiry_date);
    end loop;
  end loop;
end;
$$;
revoke all on function private.generate_driver_notifications(uuid) from public;

-- Renewed or deleted: the warning no longer holds.
create or replace function private.settle_document_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.driver_notifications n where n.entity_id = old.id and n.read_at is null;
  return null;
end;
$$;
revoke all on function private.settle_document_notice() from public;
create trigger documents_settle_notice after update of expiry_date on public.documents
  for each row when (new.expiry_date is distinct from old.expiry_date) execute function private.settle_document_notice();
create trigger documents_settle_notice_deleted after delete on public.documents
  for each row execute function private.settle_document_notice();

-- ---------------------------------------------------------------------------------------------
-- What the app asks for
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_inbox()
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
      'id', n.id, 'type', n.type, 'params', n.params, 'priority', n.priority,
      'entityType', n.entity_type, 'entityId', n.entity_id,
      'createdAt', n.created_at, 'readAt', n.read_at) order by n.created_at desc), '[]'::jsonb)
    from (
      select * from private.driver_notifications i
       where i.driver_id = v_driver.id and i.created_at > now() - interval '90 days'
       order by i.created_at desc limit 100
    ) n
  );
end;
$$;
revoke all on function public.driver_inbox() from public, anon;
grant execute on function public.driver_inbox() to authenticated;

create or replace function public.driver_mark_notifications_read(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  update private.driver_notifications n set read_at = now()
   where n.driver_id = v_driver.id and n.id = any (p_ids) and n.read_at is null;
end;
$$;
revoke all on function public.driver_mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.driver_mark_notifications_read(uuid[]) to authenticated;

create or replace function public.driver_register_device(p_token text, p_platform text, p_language text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  -- A phone belongs to whoever signed in last.
  insert into private.driver_devices as known (token, driver_id, user_id, platform, language)
  values (p_token, v_driver.id, v_driver.user_id, p_platform, p_language)
  on conflict (token) do update set
    driver_id  = excluded.driver_id,
    user_id    = excluded.user_id,
    platform   = excluded.platform,
    language   = excluded.language,
    created_at = case when known.driver_id = excluded.driver_id then known.created_at else now() end,
    updated_at = now();
  -- The last five are plenty; each reinstallation leaves one behind.
  delete from private.driver_devices d
   where d.driver_id = v_driver.id and d.token <> p_token
     and d.token not in (select k.token from private.driver_devices k
                          where k.driver_id = v_driver.id and k.token <> p_token
                          order by k.updated_at desc limit 4);
end;
$$;
revoke all on function public.driver_register_device(text, text, text) from public, anon;
grant execute on function public.driver_register_device(text, text, text) to authenticated;

create or replace function public.driver_unregister_device(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.driver_devices d where d.token = p_token and d.user_id = (select auth.uid());
end;
$$;
revoke all on function public.driver_unregister_device(text) from public, anon;
grant execute on function public.driver_unregister_device(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Push messages: only the edge function `driver-push` (service role) takes and settles them.
-- ---------------------------------------------------------------------------------------------
-- Where a notification may go: phones of the login the driver has today, registered before it.
create or replace function private.driver_push_targets(p_driver_id uuid, p_created_at timestamptz)
returns setof private.driver_devices
language sql
stable
security definer
set search_path = ''
as $$
  select dev.* from private.driver_devices dev
    join public.drivers d on d.id = dev.driver_id
   where dev.driver_id = p_driver_id and d.user_id = dev.user_id and d.status <> 'inactive' and dev.created_at <= p_created_at;
$$;
revoke all on function private.driver_push_targets(uuid, timestamptz) from public;

create or replace function private.driver_pushes_due(p_limit integer)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select n.id from private.driver_notifications n
   where n.pushed_at is null and n.read_at is null
     and n.created_at > now() - interval '1 day'
     and n.push_attempts < 5
     and (n.push_claimed_at is null or n.push_claimed_at < now() - interval '2 minutes')
     and exists (select 1 from private.driver_push_targets(n.driver_id, n.created_at))
   order by n.created_at
   limit p_limit;
$$;
revoke all on function private.driver_pushes_due(integer) from public;

-- Two calls at the same time do not take the same one: the second finds it locked or claimed.
create or replace function public.claim_driver_pushes(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_taken jsonb;
begin
  with due as (
    select l.id from private.driver_notifications l
     where l.id in (select private.driver_pushes_due(p_limit))
       and (l.push_claimed_at is null or l.push_claimed_at < now() - interval '2 minutes')
       for update skip locked
  ), taken as (
    update private.driver_notifications n
       set push_claimed_at = now(), push_attempts = n.push_attempts + 1
      from due where n.id = due.id
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', taken.id, 'type', taken.type, 'params', taken.params, 'priority', taken.priority,
           'entityType', taken.entity_type, 'entityId', taken.entity_id,
           'devices', (select coalesce(jsonb_agg(jsonb_build_object('token', t.token, 'language', t.language)), '[]'::jsonb)
                         from private.driver_push_targets(taken.driver_id, taken.created_at) t))
           order by taken.created_at), '[]'::jsonb)
    into v_taken from taken;
  return v_taken;
end;
$$;
revoke all on function public.claim_driver_pushes(integer) from public, anon, authenticated;
grant execute on function public.claim_driver_pushes(integer) to service_role;

--   p_sent:        notifications that reached a phone, or have none left to reach
--   p_dead_tokens: phones that no longer have the app
create or replace function public.settle_driver_pushes(p_sent uuid[], p_dead_tokens text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.driver_notifications n set pushed_at = now() where n.id = any (p_sent);
  delete from private.driver_devices d where d.token = any (p_dead_tokens);
end;
$$;
revoke all on function public.settle_driver_pushes(uuid[], text[]) from public, anon, authenticated;
grant execute on function public.settle_driver_pushes(uuid[], text[]) to service_role;

-- Calls the edge function, if this project is set up for it: the Vault holds `driver_push_url` and
-- `driver_push_secret`, and pg_net is there. Whatever goes wrong here must never stop the work of
-- the office.
create or replace function private.request_driver_push()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (select 1 from private.driver_pushes_due(1)) then
    return;
  end if;
  if to_regclass('vault.decrypted_secrets') is null or not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net') then
    return;
  end if;
  execute 'select max(decrypted_secret) filter (where name = ''driver_push_url''),
                  max(decrypted_secret) filter (where name = ''driver_push_secret'')
             from vault.decrypted_secrets where name in (''driver_push_url'', ''driver_push_secret'')'
     into v_url, v_secret;
  if v_url is null or v_secret is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2)'
    using v_url, jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret);
exception when others then
  raise warning 'driver push was not requested: %', sqlerrm;
end;
$$;
revoke all on function private.request_driver_push() from public;

-- pg_net sends after the commit: one call per transaction covers everything it wrote.
create or replace function private.driver_notifications_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.driver_push_requested', true), '') <> 'on'
     and exists (select 1 from private.driver_push_targets(new.driver_id, new.created_at)) then
    perform private.request_driver_push();
    perform set_config('app.driver_push_requested', 'on', true);
  end if;
  return null;
end;
$$;
revoke all on function private.driver_notifications_push() from public;
create trigger driver_notifications_push after insert on private.driver_notifications
  for each row execute function private.driver_notifications_push();

-- ---------------------------------------------------------------------------------------------
-- Clean-up and scheduled jobs
-- ---------------------------------------------------------------------------------------------
-- As in 20261205170000, plus what is kept for the drivers. A phone not seen for 90 days is forgotten.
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
begin
  delete from public.client_errors e where e.occurred_at < now() - interval '90 days';
  get diagnostics v_errors = row_count;
  delete from public.notifications n where n.created_at < now() - interval '180 days';
  get diagnostics v_notifications = row_count;
  delete from private.driver_notifications n where n.created_at < now() - interval '180 days';
  get diagnostics v_driver = row_count;
  delete from private.driver_devices d where d.updated_at < now() - interval '90 days';
  get diagnostics v_devices = row_count;
  return jsonb_build_object('client_errors', v_errors, 'notifications', v_notifications,
                            'driver_notifications', v_driver, 'driver_devices', v_devices);
end;
$$;
revoke all on function private.run_retention() from public;

do $$
begin
  begin
    create extension if not exists pg_net;
  exception when others then
    raise notice 'pg_net is not available here: %', sqlerrm;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fleetops-driver-notifications', '15 4 * * *',
      $job$ select private.generate_driver_notifications(id) from public.organizations $job$);
    -- What could not be sent at once is tried again.
    perform cron.schedule('fleetops-driver-push', '*/5 * * * *',
      $job$ select private.request_driver_push() $job$);
  end if;
end;
$$;
