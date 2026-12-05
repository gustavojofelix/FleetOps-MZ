-- FleetOps MZ — migration 9: exchange rates per organization.
--
-- exchange_rates was global and could only be written from the dashboard. Now:
--   organization_id is null ...... platform default rates (written by the service role only)
--   organization_id = <org> ...... rates the company entered (owner / admin), dated
-- A company's own rates take over from the date of its first rate for that currency; before
-- that date the platform rates apply. All rates are MZN per unit of currency.

alter table public.exchange_rates drop constraint exchange_rates_pkey;
alter table public.exchange_rates
  add column id uuid not null default gen_random_uuid() primary key,
  add column organization_id uuid references public.organizations (id) on delete cascade,
  add column updated_at timestamptz not null default now();

-- One rate per scope, currency and day (the platform scope is organization_id null).
create unique index exchange_rates_scope_idx
  on public.exchange_rates (organization_id, currency, effective_date) nulls not distinct;

alter table public.exchange_rates
  add constraint exchange_rates_mzn_is_one check (currency <> 'MZN' or rate_to_mzn = 1),
  -- MZN is the pivot: a company never needs a rate for it.
  add constraint exchange_rates_no_org_mzn check (organization_id is null or currency <> 'MZN');

create trigger exchange_rates_set_updated_at
  before update on public.exchange_rates
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Access: members read the platform rates and their company's; owner / admin write the company's
-- ---------------------------------------------------------------------------------------------
drop policy exchange_rates_select on public.exchange_rates;

create policy exchange_rates_select on public.exchange_rates for select to authenticated
  using (organization_id is null or (select private.is_member(organization_id)));
create policy exchange_rates_insert on public.exchange_rates for insert to authenticated
  with check (organization_id is not null and (select private.has_role(organization_id, array['owner', 'admin'])));
create policy exchange_rates_update on public.exchange_rates for update to authenticated
  using (organization_id is not null and (select private.has_role(organization_id, array['owner', 'admin'])))
  with check (organization_id is not null and (select private.has_role(organization_id, array['owner', 'admin'])));
create policy exchange_rates_delete on public.exchange_rates for delete to authenticated
  using (organization_id is not null and (select private.has_role(organization_id, array['owner', 'admin'])));

-- ---------------------------------------------------------------------------------------------
-- Conversion. Mirrors rateOn() in src/app/core/formatting/currency.ts.
-- ---------------------------------------------------------------------------------------------

-- MZN per unit of `p_currency` for an organization on a given day: the latest rate on or before
-- that day; for a day before every known rate, the oldest rate. Null when no rate exists at all.
create or replace function private.rate_to_mzn(p_org uuid, p_currency text, p_on date)
returns numeric
language sql
stable
set search_path = ''
as $$
  with own as (
    select r.effective_date, r.rate_to_mzn
      from public.exchange_rates r
     where r.organization_id = p_org and r.currency = p_currency
  ),
  timeline as (
    select effective_date, rate_to_mzn from own
    union all
    select r.effective_date, r.rate_to_mzn
      from public.exchange_rates r
     where r.organization_id is null and r.currency = p_currency
       and r.effective_date < coalesce((select min(effective_date) from own), 'infinity'::date)
  )
  select case when p_currency = 'MZN' then 1::numeric else coalesce(
    (select t.rate_to_mzn from timeline t where t.effective_date <= p_on order by t.effective_date desc limit 1),
    (select t.rate_to_mzn from timeline t order by t.effective_date limit 1)
  ) end;
$$;

-- Converts an amount between two currencies at the rates of a given day. Not rounded.
create or replace function private.convert_amount(p_org uuid, p_amount numeric, p_from text, p_to text, p_on date)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case when p_from = p_to then p_amount
              else p_amount * private.rate_to_mzn(p_org, p_from, p_on) / private.rate_to_mzn(p_org, p_to, p_on) end;
$$;

revoke all on function private.rate_to_mzn(uuid, text, date) from public;
revoke all on function private.convert_amount(uuid, numeric, text, text, date) from public;
grant execute on function private.rate_to_mzn(uuid, text, date) to authenticated;
grant execute on function private.convert_amount(uuid, numeric, text, text, date) to authenticated;
