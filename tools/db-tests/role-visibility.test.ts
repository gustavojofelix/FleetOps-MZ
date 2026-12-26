import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLES, Role, TestDatabase } from './harness';

const SEES_MONEY: Role[] = ['owner', 'admin', 'fleet_manager', 'finance', 'viewer'];
const PRICES_TRIPS: Role[] = ['owner', 'admin', 'fleet_manager', 'finance'];

/** Columns only some roles see, per table with a `_visible` view. */
const HIDDEN: Record<string, string[]> = {
  trips: ['revenue_amount', 'revenue_currency'],
  customers: ['credit_limit_amount', 'credit_limit_currency', 'outstanding_balance_amount', 'outstanding_balance_currency'],
  maintenance_records: ['parts_cost', 'labour_cost', 'total_cost'],
};

describe('what each role sees of the money', () => {
  let db: TestDatabase;
  let org: string;
  let stranger: string;
  const members = {} as Record<Role, string>;

  beforeAll(async () => {
    db = await TestDatabase.create();
    const a = await db.createOrganization('Alfa Transportes', 'owner@alfa.test');
    org = a.organizationId;
    members.owner = a.ownerId;
    for (const role of ROLES.filter((r) => r !== 'owner')) members[role] = await db.addMember(org, role, `${role}@alfa.test`);
    await db.as(a.ownerId, (s) => s.query('select public.seed_demo_data()'));
    stranger = (await db.createOrganization('Beta Cargas', 'owner@beta.test')).ownerId;
  });

  afterAll(() => db.close());

  describe.each(Object.entries(HIDDEN))('%s', (table, hidden) => {
    it('gives every member the rows, and the amounts only to who may see them', async () => {
      const [{ count }] = await db.admin<{ count: number }>(`select count(*)::int as count from public.${table} where organization_id = $1`, [org]);
      for (const role of ROLES) {
        const rows = await db.as(members[role], (s) => s.query(`select * from public.${table}_visible`));
        expect(rows, role).toHaveLength(count);
        for (const column of hidden) {
          const known = rows.filter((row) => row[column] !== null).length;
          expect(known, `${role} ${column}`).toBe(SEES_MONEY.includes(role) ? count : 0);
        }
      }
    });

    it('never gives the amounts from the table itself', async () => {
      for (const column of hidden) {
        for (const role of ['owner', 'dispatcher'] as const) {
          expect((await db.denied(members[role], `select ${column} from public.${table}`)).message).toMatch(/permission denied/);
        }
      }
      // Nor by filtering on them, or getting them back from a change.
      expect((await db.denied(members.dispatcher, `select id from public.${table} where ${hidden[0]} > '0'`)).message).toMatch(/permission denied/);
      expect((await db.denied(members.dispatcher, `update public.${table} set notes = 'x' returning *`)).message).toMatch(/permission denied/);
    });

    it('has a view with every column of the table, closed to others and to writes', async () => {
      const columns = (name: string) =>
        db.admin<{ column_name: string }>(
          `select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 order by column_name`,
          [name],
        );
      expect(await columns(`${table}_visible`)).toEqual(await columns(table));
      expect(await db.as(stranger, (s) => s.query(`select 1 from public.${table}_visible`))).toHaveLength(0);
      expect((await db.denied(null, `select 1 from public.${table}_visible`)).message).toMatch(/permission denied/);
      for (const sql of [`update public.${table}_visible set notes = 'x'`, `delete from public.${table}_visible`]) {
        expect((await db.denied(members.owner, sql)).message).toMatch(/permission denied/);
      }
    });
  });

  it.each(['fuel_records', 'expenses', 'trip_profitability', 'fuel_analysis'])('hides %s from the dispatcher only', async (relation) => {
    for (const role of ROLES) {
      const count = await db.as(members[role], (s) => s.value<number>(`select count(*)::int from public.${relation}`));
      expect(count > 0, role).toBe(SEES_MONEY.includes(role));
    }
  });

  it('keeps the notifications about costs from the dispatcher', async () => {
    await db.admin(
      `insert into public.notifications (organization_id, category, title_key, message_key)
       values ($1, 'fuel_anomaly', 't', 'm'), ($1, 'expense_approval', 't', 'm'), ($1, 'trip_delay', 't', 'm')`,
      [org],
    );
    const categories = async (role: Role) =>
      (await db.as(members[role], (s) => s.query<{ category: string }>('select distinct category from public.notifications_feed'))).map((r) => r.category);
    expect(await categories('finance')).toEqual(expect.arrayContaining(['fuel_anomaly', 'expense_approval', 'trip_delay']));
    const seen = await categories('dispatcher');
    expect(seen).toContain('trip_delay');
    expect(seen).not.toContain('fuel_anomaly');
    expect(seen).not.toContain('expense_approval');
  });

  it('keeps the receipts from the dispatcher, but not the documents', async () => {
    for (const folder of ['fuel', 'expenses', 'documents']) {
      await db.admin(`insert into storage.objects (bucket_id, name) values ('files', $1)`, [`${org}/${folder}/r1/a.pdf`]);
    }
    const files = async (role: Role) => (await db.as(members[role], (s) => s.query<{ name: string }>('select name from storage.objects'))).length;
    expect(await files('viewer')).toBe(3);
    expect(await files('dispatcher')).toBe(1);
  });

  it('gives the dispatcher the trip counts of the dashboard and the customers, without money', async () => {
    type Period = { current: Record<string, number>; trend: Record<string, number>[] };
    const dashboard = (role: Role) => db.as(members[role], (s) => s.value<Period>('select public.dashboard_metrics($1, null, null)', [org]));
    const [full, limited] = [await dashboard('owner'), await dashboard('dispatcher')];
    expect(full.current['revenue']).toBeGreaterThan(0);
    expect(limited.current['finishedTrips']).toBe(full.current['finishedTrips']);
    for (const key of ['revenue', 'directCosts', 'operatingExpenses', 'fuelCost', 'maintenanceCost']) expect(limited.current[key], key).toBe(0);
    for (const point of limited.trend) expect([point['revenue'], point['directCosts'], point['maintenanceCost']]).toEqual([0, 0, 0]);

    const customers = (role: Role) =>
      db.as(members[role], (s) => s.query('select * from public.customer_metrics($1) order by customer_id', [org]));
    const [all, counts] = [await customers('owner'), await customers('dispatcher')];
    expect(counts.map((r) => [r['customer_id'], r['trips_total']])).toEqual(all.map((r) => [r['customer_id'], r['trips_total']]));
    expect(counts.every((r) => Number(r['revenue_total']) === 0 && r['margin_ratio'] === null)).toBe(true);
  });

  describe('the value of a trip', () => {
    const tripId = async () => (await db.admin<{ id: string }>(`select id from public.trips where organization_id = $1 and status = 'planned' limit 1`, [org]))[0].id;
    const value = async (id: string) =>
      (await db.admin<{ v: string }>('select revenue_amount::int || revenue_currency as v from public.trips where id = $1', [id]))[0].v;

    it.each(ROLES)('set by %s', async (role) => {
      const id = await tripId();
      const call = 'select public.set_trip_revenue($1, $2, $3)';
      const amount = 1000 + ROLES.indexOf(role);
      if (PRICES_TRIPS.includes(role)) {
        await db.as(members[role], (s) => s.query(call, [id, amount, 'USD']));
        expect(await value(id)).toBe(`${amount}USD`);
      } else {
        expect((await db.denied(members[role], call, [id, amount, 'USD'])).message).toMatch(/cannot set the value/);
      }
    });

    it('is not set from another company, nor below zero', async () => {
      const id = await tripId();
      expect((await db.denied(stranger, 'select public.set_trip_revenue($1, 1, $2)', [id, 'USD'])).message).toMatch(/not found/);
      expect((await db.denied(members.finance, 'select public.set_trip_revenue($1, -1, $2)', [id, 'USD'])).message).toMatch(/check constraint/);
    });

    it('stays as it was when a dispatcher plans, edits and moves a trip', async () => {
      const id = await tripId();
      const before = await value(id);
      await db.as(members.dispatcher, async (s) => {
        await s.query(`update public.trips set notes = 'portão 3' where id = $1 returning id`, [id]);
        await s.query(`select public.change_trip_status($1, 'preparing')`, [id]);
      });
      expect(await value(id)).toBe(before);
      expect((await db.denied(members.dispatcher, 'update public.trips set revenue_amount = 1 where id = $1', [id])).message).toMatch(/cannot set the value/);

      const [source] = await db.admin<Record<string, unknown>>(
        'select organization_id, customer_id, vehicle_id, driver_id, origin, destination, planned_distance_km, cargo, planned_departure, planned_arrival from public.trips where id = $1',
        [id],
      );
      const created = await db.as(members.dispatcher, (s) => s.value<string>('select public.create_trip($1)', [JSON.stringify(source)]));
      expect(await value(created)).toBe('0MZN');
      const priced = JSON.stringify({ ...source, revenue_amount: 5 });
      expect((await db.denied(members.dispatcher, 'select public.create_trip($1)', [priced])).message).toMatch(/cannot set the value/);
    });
  });

  it('lets a dispatcher keep customers, but not their credit', async () => {
    const id = await db.as(members.dispatcher, (s) =>
      s.value<string>(`insert into public.customers (organization_id, name, segment) values ($1, 'Novo', 'mining') returning id`, [org]),
    );
    await db.as(members.dispatcher, (s) => s.query(`update public.customers set phone = '84' where id = $1 returning id`, [id]));
    expect((await db.denied(members.dispatcher, 'update public.customers set credit_limit_amount = 9 where id = $1', [id])).message).toMatch(/credit/);
    await db.as(members.finance, (s) => s.query('update public.customers set credit_limit_amount = 9 where id = $1 returning id', [id]));
  });
});
