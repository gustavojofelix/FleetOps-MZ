-- FleetOps MZ — migration 8: reference numbers assigned by the database.
--
-- The browser used to compute "highest reference + 1" from the rows it had loaded, which breaks
-- once a table has more rows than one API response and lets two users pick the same number.
-- Now a row inserted without a reference gets the next one of its series:
--   trips ................ VG-<year>-0001     maintenance_records .. OT-<year>-0001
--   fuel_records ......... ABS-00001          expenses ............. DSP-00001
--   documents ............ DOC-00001
-- A reference typed by the user is kept as it is.

-- ---------------------------------------------------------------------------------------------
-- Counters: one row per organization, series and period (the year, for yearly series)
-- ---------------------------------------------------------------------------------------------
create table public.reference_counters (
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  kind             text not null,              -- the table the series belongs to
  period           text not null default '',   -- 'YYYY' for yearly series, '' otherwise
  last_value       integer not null check (last_value >= 0),
  primary key (organization_id, kind, period)
);

-- Only private.assign_reference() (security definer) touches the counters.
alter table public.reference_counters enable row level security;
revoke all on public.reference_counters from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Trigger function. Arguments: column, prefix, yearly ('true' | 'false'), minimum digits.
-- ---------------------------------------------------------------------------------------------
create or replace function private.assign_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_column    text := tg_argv[0];
  v_prefix    text := tg_argv[1];
  v_yearly    boolean := tg_argv[2]::boolean;
  v_digits    integer := tg_argv[3]::integer;
  v_period    text := '';
  v_stem      text;
  v_next      integer;
  v_reference text;
  v_taken     boolean;
begin
  if coalesce(trim(to_jsonb(new) ->> v_column), '') <> '' then
    return new;
  end if;

  if v_yearly then
    select to_char(now() at time zone o.time_zone, 'YYYY') into v_period
      from public.organizations o where o.id = new.organization_id;
  end if;
  v_stem := v_prefix || '-' || case when v_yearly then v_period || '-' else '' end;

  update public.reference_counters c
     set last_value = c.last_value + 1
   where c.organization_id = new.organization_id and c.kind = tg_table_name and c.period = v_period
  returning c.last_value into v_next;

  if not found then
    -- First use of the series: continue after the highest reference already in the table.
    execute format(
      'select coalesce(max(substring(%1$I from %2$L)::integer), 0) from public.%3$I where organization_id = $1',
      v_column, '^' || v_stem || '(\d{1,9})$', tg_table_name
    ) into v_next using new.organization_id;

    insert into public.reference_counters as c (organization_id, kind, period, last_value)
    values (new.organization_id, tg_table_name, v_period, v_next + 1)
    on conflict (organization_id, kind, period) do update set last_value = c.last_value + 1
    returning c.last_value into v_next;
  end if;

  -- Skip numbers a user already typed by hand.
  loop
    v_reference := v_stem || lpad(v_next::text, greatest(v_digits, length(v_next::text)), '0');
    execute format('select exists (select 1 from public.%1$I where organization_id = $1 and %2$I = $2)', tg_table_name, v_column)
      into v_taken using new.organization_id, v_reference;
    exit when not v_taken;

    update public.reference_counters c
       set last_value = c.last_value + 1
     where c.organization_id = new.organization_id and c.kind = tg_table_name and c.period = v_period
    returning c.last_value into v_next;
  end loop;

  return jsonb_populate_record(new, jsonb_build_object(v_column, v_reference));
end;
$$;

revoke all on function private.assign_reference() from public;

create trigger trips_assign_reference
  before insert on public.trips
  for each row execute function private.assign_reference('reference', 'VG', 'true', '4');

create trigger maintenance_records_assign_reference
  before insert on public.maintenance_records
  for each row execute function private.assign_reference('work_order_number', 'OT', 'true', '4');

create trigger fuel_records_assign_reference
  before insert on public.fuel_records
  for each row execute function private.assign_reference('reference', 'ABS', 'false', '5');

create trigger expenses_assign_reference
  before insert on public.expenses
  for each row execute function private.assign_reference('reference', 'DSP', 'false', '5');

create trigger documents_assign_reference
  before insert on public.documents
  for each row execute function private.assign_reference('reference', 'DOC', 'false', '5');
