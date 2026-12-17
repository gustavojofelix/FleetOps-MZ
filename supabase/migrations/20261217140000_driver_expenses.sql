-- FleetOps MZ — expenses, fuel and receipts recorded by the driver in the FleetOps Driver app.
--
-- Model:
--   * What a driver records becomes an ordinary row of `expenses` (pending approval, like any
--     other) or `fuel_records` (no approval: it counts at once, as when the office enters it).
--     `private.driver_costs` remembers which rows came from which driver.
--   * The phone chooses the record's id, so a submission sent twice is recognised and the folder
--     of the receipt is known. Order: the record, then the file, then `driver_confirm_receipt()`.
--     `receipt_file_name` is set by that last step, so it never names a file that is not there.
--   * The office has the last word: a driver can correct an expense until it is approved.

-- ---------------------------------------------------------------------------------------------
-- Expenses: why one was rejected, which driver submitted it, and the cost of a night on the road
-- ---------------------------------------------------------------------------------------------
alter table public.expenses
  add column rejection_reason        text not null default '',
  add column submitted_by_driver_id  uuid,
  add constraint expenses_submitted_by_driver_fkey
    foreign key (organization_id, submitted_by_driver_id)
    references public.drivers (organization_id, id) on delete set null (submitted_by_driver_id);

alter table public.expenses drop constraint expenses_category_check;
alter table public.expenses add constraint expenses_category_check
  check (category in ('tolls', 'border_fees', 'driver_allowance', 'parking', 'loading', 'repairs', 'tyres', 'insurance', 'permits', 'fines', 'accommodation', 'other'));

-- The same as in 20261111180000, plus: a reason only stays with a rejected expense.
create or replace function private.guard_expense_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.approval_status <> 'pending'
     and (tg_op = 'INSERT' or new.approval_status is distinct from old.approval_status)
     and (select auth.uid()) is not null   -- server-side jobs / seeds run without a user
     and not private.has_role(new.organization_id, array['owner', 'admin', 'finance']) then
    raise exception 'only owner, admin or finance can approve or reject expenses' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' or new.approval_status is distinct from old.approval_status then
    new.approved_by := case when new.approval_status = 'pending' then null else (select auth.uid()) end;
    new.approved_at := case when new.approval_status = 'pending' then null else now() end;
  end if;
  if new.approval_status <> 'rejected' then
    new.rejection_reason := '';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Which costs a driver submitted. Stays when the office deletes the cost, so that a late copy of
-- the same submission does not bring it back. Not reachable by the API.
-- ---------------------------------------------------------------------------------------------
create table private.driver_costs (
  id               uuid primary key,          -- the id of the expenses / fuel_records row
  kind             text not null check (kind in ('expenses', 'fuel')),   -- also the storage folder
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  driver_id        uuid not null references public.drivers (id) on delete cascade,
  operation_id     text not null,             -- the last submission applied
  submitted_at     timestamptz not null,
  -- What `expenses` has no column for: it keeps a day, the driver's receipt has a time.
  paid_at          timestamptz not null,
  odometer_km      integer
);
create index driver_costs_driver_idx on private.driver_costs (driver_id);
create index driver_costs_organization_idx on private.driver_costs (organization_id);
revoke all on private.driver_costs from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- One expense or fuel record, submitted (or corrected) by the driver.
--   p_expense: { operationId, id, category, amount, currency, paidAt, submittedAt?, supplier,
--                description?, tripId?, vehicleId?, odometerKm?, receiptFileName?,
--                litres?, pricePerLitre?, fullTank?, station? }   -- the last four: category 'fuel'
--   answer:    { result: 'accepted' | 'duplicate' | 'conflict' | 'rejected' | 'retryable', code?,
--                receiptFileName? }
-- "conflict": the office already closed or deleted it; "rejected": the driver can correct it.
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_submit_expense(p_expense jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver     public.drivers := private.current_driver();
  v_id         uuid;
  v_operation  text := p_expense ->> 'operationId';
  v_category   text := p_expense ->> 'category';
  v_kind       text := case when p_expense ->> 'category' = 'fuel' then 'fuel' else 'expenses' end;
  v_cost       private.driver_costs;
  v_trip       public.trips;
  v_vehicle    uuid;
  v_amount     numeric;
  v_currency   text := p_expense ->> 'currency';
  v_litres     numeric;
  v_price      numeric;
  v_odometer   numeric;
  v_paid_at    timestamptz;
  v_supplier   text := left(trim(coalesce(p_expense ->> 'supplier', '')), 120);
  v_text       text := left(trim(coalesce(p_expense ->> 'description', '')), 500);
  v_station    text := left(trim(coalesce(p_expense ->> 'station', '')), 120);
  v_exists     boolean;
  v_status     text;
  v_receipt    text;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  v_id := (p_expense ->> 'id')::uuid;
  if v_id is null or coalesce(length(v_operation), 0) not between 1 and 100 then
    return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
  end if;

  -- Two copies of the same submission wait for each other.
  perform pg_advisory_xact_lock(hashtextextended('driver_cost:' || v_id, 0));
  select * into v_cost from private.driver_costs where id = v_id;
  if v_cost.id is not null then
    if v_cost.driver_id <> v_driver.id then
      return jsonb_build_object('result', 'rejected', 'code', 'invalidOperation');
    end if;
    if v_cost.kind = 'fuel' then
      select true, 'recorded', f.receipt_file_name into v_exists, v_status, v_receipt from public.fuel_records f where f.id = v_id;
    else
      select true, e.approval_status, e.receipt_file_name into v_exists, v_status, v_receipt from public.expenses e where e.id = v_id for update;
    end if;
    if v_exists is not true then
      return jsonb_build_object('result', 'conflict', 'code', 'expenseRemoved');
    end if;
    if v_cost.operation_id = v_operation then
      return jsonb_build_object('result', 'duplicate', 'receiptFileName', v_receipt);
    end if;
    if v_status in ('approved', 'recorded') then
      return jsonb_build_object('result', 'conflict', 'code', 'expenseClosed');
    end if;
    if v_kind <> v_cost.kind then
      return jsonb_build_object('result', 'rejected', 'code', 'categoryLocked');
    end if;
  end if;

  if not private.org_writable(v_driver.organization_id) then
    return jsonb_build_object('result', 'retryable', 'code', 'companyReadOnly');
  end if;

  -- The app's names for the categories of `expenses`.
  v_category := case v_category when 'allowance' then 'driver_allowance' else v_category end;
  if v_category is null or v_category not in ('fuel', 'tolls', 'parking', 'driver_allowance', 'loading', 'repairs', 'accommodation', 'other') then
    return jsonb_build_object('result', 'rejected', 'code', 'categoryInvalid');
  end if;
  v_amount := round((p_expense ->> 'amount')::numeric, 2);
  if v_amount is null or v_amount <= 0 or v_amount > 10000000 or v_currency is null or v_currency not in ('MZN', 'USD', 'ZAR') then
    return jsonb_build_object('result', 'rejected', 'code', 'amountInvalid');
  end if;
  v_paid_at := (p_expense ->> 'paidAt')::timestamptz;
  if v_paid_at is null or v_paid_at > now() + interval '1 day' or v_paid_at < now() - interval '1 year' then
    return jsonb_build_object('result', 'rejected', 'code', 'dateInvalid');
  end if;
  v_paid_at := least(v_paid_at, now());   -- a phone whose clock runs a little ahead
  v_odometer := (p_expense ->> 'odometerKm')::numeric;
  if v_odometer < 0 or v_odometer > 9999999 or (v_kind = 'fuel' and v_odometer is null) then
    return jsonb_build_object('result', 'rejected', 'code', 'odometerInvalid');
  end if;

  if p_expense ->> 'tripId' is not null then
    select * into v_trip from public.trips t
     where t.id = (p_expense ->> 'tripId')::uuid and t.organization_id = v_driver.organization_id
       -- Also a trip the driver worked on before dispatch gave it to someone else.
       and (t.driver_id = v_driver.id
            or exists (select 1 from private.driver_operations o where o.trip_id = t.id and o.driver_id = v_driver.id));
    if v_trip.id is null then
      return jsonb_build_object('result', 'rejected', 'code', 'expenseTripNotYours');
    end if;
  end if;
  -- The truck of the trip; otherwise the one the phone knew, if it is one of this driver's.
  v_vehicle := v_trip.vehicle_id;
  if v_vehicle is null then
    select v.id into v_vehicle from public.vehicles v
     where v.organization_id = v_driver.organization_id
       and v.id = nullif(p_expense ->> 'vehicleId', '')::uuid
       and (v.id = v_driver.assigned_vehicle_id
            or exists (select 1 from public.trips t where t.vehicle_id = v.id and t.driver_id = v_driver.id));
    v_vehicle := coalesce(v_vehicle, v_driver.assigned_vehicle_id);
  end if;

  -- A correction keeps the stored receipt while the driver's copy still names it. A new one is
  -- recorded only when its file arrives.
  if v_receipt is distinct from (p_expense ->> 'receiptFileName') then
    v_receipt := null;
  end if;

  if v_kind = 'fuel' then
    if v_vehicle is null then
      return jsonb_build_object('result', 'rejected', 'code', 'fuelNeedsVehicle');
    end if;
    v_litres := round((p_expense ->> 'litres')::numeric, 2);
    v_price := round((p_expense ->> 'pricePerLitre')::numeric, 3);
    if v_litres is null or v_litres <= 0 or v_litres > 2000 or v_price is null or v_price <= 0 or v_price > 100000 then
      return jsonb_build_object('result', 'rejected', 'code', 'fuelInvalid');
    end if;
    insert into public.fuel_records (
      id, organization_id, "timestamp", vehicle_id, driver_id, trip_id, odometer_km, litres,
      price_per_litre_amount, price_per_litre_currency, total_amount_amount, total_amount_currency,
      full_tank, station, location, notes)
    values (
      v_id, v_driver.organization_id, v_paid_at, v_vehicle, v_driver.id, v_trip.id, round(v_odometer)::integer, v_litres,
      v_price, v_currency, v_amount, v_currency,
      coalesce((p_expense ->> 'fullTank')::boolean, true), left(v_supplier, 80),
      case when v_station = v_supplier then '' else left(v_station, 80) end, v_text);
    -- As when the office records fuel: the reading moves the truck's odometer forward. A jump no
    -- truck makes between two fills is a typing mistake: the record keeps it, the truck does not.
    update public.vehicles set odometer_km = round(v_odometer)::integer
     where id = v_vehicle and round(v_odometer) > odometer_km and (odometer_km = 0 or round(v_odometer) <= odometer_km + 10000);
  elsif v_cost.id is null then
    insert into public.expenses (
      id, organization_id, date, category, amount_amount, amount_currency, vehicle_id, trip_id, driver_id,
      vendor, description, submitted_by_driver_id)
    values (
      v_id, v_driver.organization_id,
      (select (v_paid_at at time zone o.time_zone)::date from public.organizations o where o.id = v_driver.organization_id),
      v_category, v_amount, v_currency, v_vehicle, v_trip.id, v_driver.id, v_supplier, v_text, v_driver.id);
  else
    update public.expenses set
      date              = (select (v_paid_at at time zone o.time_zone)::date from public.organizations o where o.id = v_driver.organization_id),
      category          = v_category,
      amount_amount     = v_amount,
      amount_currency   = v_currency,
      vehicle_id        = v_vehicle,
      trip_id           = v_trip.id,
      vendor            = v_supplier,
      description       = v_text,
      approval_status   = 'pending',
      receipt_file_name = v_receipt
    where id = v_id;
  end if;

  insert into private.driver_costs (id, kind, organization_id, driver_id, operation_id, submitted_at, paid_at, odometer_km)
  values (v_id, v_kind, v_driver.organization_id, v_driver.id, v_operation,
          least(coalesce((p_expense ->> 'submittedAt')::timestamptz, now()), now()), v_paid_at, round(v_odometer)::integer)
  on conflict (id) do update set
    operation_id = excluded.operation_id, submitted_at = excluded.submitted_at,
    paid_at = excluded.paid_at, odometer_km = excluded.odometer_km;
  return jsonb_build_object('result', 'accepted', 'receiptFileName', v_receipt);
end;
$$;
revoke all on function public.driver_submit_expense(jsonb) from public, anon;
grant execute on function public.driver_submit_expense(jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Receipts: `{organization_id}/{fuel|expenses}/{record_id}/receipt-…` in the bucket `files`
-- ---------------------------------------------------------------------------------------------
-- Whether a file belongs to a cost this driver submitted; to add one, it must still lack a
-- receipt or (an expense) wait for the office. A stored receipt is never replaced or deleted.
create or replace function private.driver_owns_receipt(p_name text, p_adding boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
  v_cost   private.driver_costs;
begin
  if v_driver.id is null then
    return false;
  end if;
  select * into v_cost from private.driver_costs c
   where c.driver_id = v_driver.id
     and c.organization_id = private.file_org(p_name)
     and c.kind = split_part(p_name, '/', 2)
     and c.id::text = split_part(p_name, '/', 3);
  if v_cost.id is null then
    return false;
  end if;
  if not p_adding then
    return true;
  end if;
  return split_part(p_name, '/', 4) ~ '^receipt-[A-Za-z0-9._-]{1,100}$'
     and split_part(p_name, '/', 5) = ''
     and private.org_writable(v_cost.organization_id)
     and case v_cost.kind
           when 'fuel' then exists (select 1 from public.fuel_records f where f.id = v_cost.id and f.receipt_file_name is null)
           else exists (select 1 from public.expenses e where e.id = v_cost.id and (e.approval_status = 'pending' or e.receipt_file_name is null))
         end;
end;
$$;
revoke all on function private.driver_owns_receipt(text, boolean) from public;
grant execute on function private.driver_owns_receipt(text, boolean) to authenticated;

create policy files_driver_select on storage.objects for select to authenticated
  using (bucket_id = 'files' and (select private.driver_owns_receipt(name, false)));
create policy files_driver_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'files' and (select private.driver_owns_receipt(name, true)));

-- The file arrived: from here on the office sees that there is a receipt.
create or replace function public.driver_confirm_receipt(p_id uuid, p_file_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
  v_cost   private.driver_costs;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  select * into v_cost from private.driver_costs where id = p_id and driver_id = v_driver.id;
  if v_cost.id is null or not exists (
    select 1 from storage.objects o
     where o.bucket_id = 'files'
       and o.name = v_cost.organization_id || '/' || v_cost.kind || '/' || v_cost.id || '/' || p_file_name
  ) then
    return jsonb_build_object('result', 'retryable', 'code', 'receiptMissing');
  end if;
  if v_cost.kind = 'fuel' then
    update public.fuel_records set receipt_file_name = p_file_name where id = p_id and receipt_file_name is null;
  else
    update public.expenses set receipt_file_name = p_file_name
     where id = p_id and (receipt_file_name is null or approval_status = 'pending') and receipt_file_name is distinct from p_file_name;
  end if;
  return jsonb_build_object('result', 'accepted');
end;
$$;
revoke all on function public.driver_confirm_receipt(uuid, text) from public, anon;
grant execute on function public.driver_confirm_receipt(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- What the driver submitted, as the office has it now. Older than 180 days only while open.
-- ---------------------------------------------------------------------------------------------
create or replace function public.driver_expenses()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_driver public.drivers := private.current_driver();
  v_zone   text;
begin
  if v_driver.id is null then
    raise exception 'this account has no driver access' using errcode = '42501';
  end if;
  select time_zone into v_zone from public.organizations where id = v_driver.organization_id;
  return (
    select coalesce(jsonb_agg(cost.body order by cost.paid_at desc), '[]'::jsonb)
    from (
      select c.paid_at, jsonb_build_object(
        'id', e.id, 'reference', e.reference,
        'category', case e.category when 'driver_allowance' then 'allowance' else e.category end,
        'amount', e.amount_amount, 'currency', e.amount_currency,
        -- The time the driver gave, unless the office corrected the day.
        'paidAt', case when (c.paid_at at time zone v_zone)::date = e.date then c.paid_at else (e.date + time '12:00') at time zone v_zone end,
        'supplier', e.vendor, 'description', e.description, 'odometerKm', c.odometer_km,
        'tripId', e.trip_id, 'vehicleId', e.vehicle_id,
        'status', e.approval_status, 'rejectionReason', nullif(e.rejection_reason, ''), 'reviewedAt', e.approved_at,
        'submittedAt', c.submitted_at, 'receiptFileName', e.receipt_file_name,
        'createdAt', e.created_at, 'updatedAt', e.updated_at
      ) as body
      from private.driver_costs c
      join public.expenses e on e.id = c.id
      where c.driver_id = v_driver.id and c.kind = 'expenses'
        and (c.submitted_at > now() - interval '180 days' or e.approval_status <> 'approved')
      union all
      select c.paid_at, jsonb_build_object(
        'id', f.id, 'reference', f.reference, 'category', 'fuel',
        'amount', f.total_amount_amount, 'currency', f.total_amount_currency,
        'paidAt', f."timestamp",
        'supplier', f.station, 'station', coalesce(nullif(f.location, ''), f.station),
        'description', f.notes, 'odometerKm', f.odometer_km,
        'litres', f.litres, 'pricePerLitre', f.price_per_litre_amount, 'fullTank', f.full_tank,
        'tripId', f.trip_id, 'vehicleId', f.vehicle_id,
        'status', 'recorded', 'submittedAt', c.submitted_at, 'receiptFileName', f.receipt_file_name,
        'createdAt', f.created_at, 'updatedAt', f.updated_at
      )
      from private.driver_costs c
      join public.fuel_records f on f.id = c.id
      where c.driver_id = v_driver.id and c.kind = 'fuel' and c.submitted_at > now() - interval '180 days'
    ) cost
  );
end;
$$;
revoke all on function public.driver_expenses() from public, anon;
grant execute on function public.driver_expenses() to authenticated;
