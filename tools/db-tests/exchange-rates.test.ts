import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

describe('exchange rates per organization', () => {
  let db: TestDatabase;
  let orgA: string;
  let ownerA: string;
  let financeA: string;
  let orgB: string;
  let ownerB: string;

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: orgA, ownerId: ownerA } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    financeA = await db.addMember(orgA, 'finance', 'finance@alfa.test');
    ({ organizationId: orgB, ownerId: ownerB } = await db.createOrganization('Beta Cargas', 'owner@beta.test'));
  });

  afterAll(() => db.close());

  const addRate = (user: string, org: string, currency: string, date: string, rate: number) =>
    db.as(user, (s) =>
      s.query(`insert into public.exchange_rates (organization_id, currency, effective_date, rate_to_mzn) values ($1, $2, $3, $4)`, [
        org,
        currency,
        date,
        rate,
      ]),
    );

  const rate = (user: string, org: string, currency: string, on: string) =>
    db.as(user, async (s) => Number(await s.value(`select private.rate_to_mzn($1, $2, $3)`, [org, currency, on])));

  it('uses the platform rates until the company enters its own', async () => {
    expect(await rate(ownerA, orgA, 'USD', '2026-12-01')).toBe(63.9);
    expect(await rate(ownerA, orgA, 'MZN', '2026-12-01')).toBe(1);
    // Before the first known rate: the oldest one.
    expect(await rate(ownerA, orgA, 'USD', '2020-01-01')).toBe(63.9);
  });

  it('lets owner and admin enter rates, and nobody else', async () => {
    await addRate(ownerA, orgA, 'USD', '2026-11-15', 64.5);
    await addRate(ownerA, orgA, 'USD', '2026-12-01', 65.25);
    const error = await db.denied(
      financeA,
      `insert into public.exchange_rates (organization_id, currency, effective_date, rate_to_mzn) values ($1, 'ZAR', '2026-12-01', 3.6)`,
      [orgA],
    );
    expect(error.message).toMatch(/row-level security/);
  });

  it('applies the rate in force on the day of the transaction', async () => {
    expect(await rate(ownerA, orgA, 'USD', '2026-11-01')).toBe(63.9); // before the company's first rate
    expect(await rate(ownerA, orgA, 'USD', '2026-11-15')).toBe(64.5);
    expect(await rate(ownerA, orgA, 'USD', '2026-11-30')).toBe(64.5);
    expect(await rate(ownerA, orgA, 'USD', '2027-03-01')).toBe(65.25);
    expect(await rate(financeA, orgA, 'USD', '2027-03-01')).toBe(65.25); // every member converts the same way
  });

  it('converts between two foreign currencies through MZN', async () => {
    const zar = await db.as(ownerA, async (s) =>
      Number(await s.value(`select round(private.convert_amount($1, 100, 'USD', 'ZAR', '2026-12-05'), 2)`, [orgA])),
    );
    expect(zar).toBe(Math.round(((100 * 65.25) / 3.55) * 100) / 100);
  });

  it('keeps one rate per currency and day', async () => {
    const error = await db.denied(
      ownerA,
      `insert into public.exchange_rates (organization_id, currency, effective_date, rate_to_mzn) values ($1, 'USD', '2026-12-01', 70)`,
      [orgA],
    );
    expect(error.message).toMatch(/duplicate key/);
  });

  it('isolates the rates of each company', async () => {
    const visible = await db.as(ownerB, (s) => s.query(`select 1 from public.exchange_rates where organization_id = $1`, [orgA]));
    expect(visible).toHaveLength(0);
    expect(await rate(ownerB, orgB, 'USD', '2027-03-01')).toBe(63.9);
    // Asking for another company's rates only ever returns the platform ones.
    expect(await rate(ownerB, orgA, 'USD', '2027-03-01')).toBe(63.9);
    const error = await db.denied(
      ownerB,
      `insert into public.exchange_rates (organization_id, currency, effective_date, rate_to_mzn) values ($1, 'ZAR', '2026-12-01', 9)`,
      [orgA],
    );
    expect(error.message).toMatch(/row-level security/);
  });

  it('protects the platform rates', async () => {
    const error = await db.denied(
      ownerA,
      `insert into public.exchange_rates (organization_id, currency, effective_date, rate_to_mzn) values (null, 'USD', '2026-12-01', 1)`,
    );
    expect(error.message).toMatch(/row-level security/);
    const changed = await db.as(ownerA, (s) =>
      s.query(`update public.exchange_rates set rate_to_mzn = 1 where organization_id is null and currency = 'USD' returning id`),
    );
    expect(changed).toHaveLength(0);
  });

  it('rejects a company rate for MZN', async () => {
    const error = await db.denied(
      ownerA,
      `insert into public.exchange_rates (organization_id, currency, effective_date, rate_to_mzn) values ($1, 'MZN', '2026-12-01', 1)`,
      [orgA],
    );
    expect(error.message).toMatch(/exchange_rates_no_org_mzn/);
  });
});
