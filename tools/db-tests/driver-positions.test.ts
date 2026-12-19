import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

type Json = Record<string, any>;

describe('positions shared by the driver', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let dispatcher: string;
  let foreigner: string;
  let driverId: string;
  let driverUser: string;
  let otherDriver: string;
  let otherUser: string;
  let trip: string;
  let sequence = 0;

  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const call = (name: string, user: string, arg: unknown) => db.as(user, (s) => s.value<Json>(`select public.${name}($1)`, [arg]));
  const position = (extra: Json = {}): Json => ({
    id: randomUUID(),
    tripId: trip,
    latitude: -19.2097,
    longitude: 33.9333,
    accuracyM: 18.4,
    speedKmh: 71.6,
    headingDeg: 12.2,
    fixedAt: ago(1),
    recordedAt: ago(1),
    ...extra,
  });
  const send = (sent: Json, user = driverUser) => call('driver_submit_position', user, sent);
  const step = (action: string, occurredAt = ago(0)) => call('driver_apply_operation', driverUser, { id: `op-${++sequence}`, tripId: trip, action, occurredAt });
  const stored = () => db.admin<Json>('select * from public.trip_positions where trip_id = $1 order by recorded_at', [trip]);
  const NOT_KEPT = { result: 'accepted', code: 'notKept' };

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    foreigner = (await db.createOrganization('Beta Cargas', 'owner@beta.test')).ownerId;
    await db.as(owner, (s) => s.query('select public.seed_demo_data()'));
    dispatcher = await db.addMember(org, 'dispatcher', 'dispatch@alfa.test');
    const drivers = await db.admin<{ id: string }>(
      `select d.id from public.drivers d where d.organization_id = $1 and d.status = 'active'
         and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('in_transit', 'delayed')) limit 2`,
      [org],
    );
    [driverId, otherDriver] = drivers.map((d) => d.id);
    driverUser = await db.createUser('258840000001@drivers.test');
    otherUser = await db.createUser('258840000002@drivers.test');
    await db.admin('update public.drivers set user_id = $2 where id = $1', [driverId, driverUser]);
    await db.admin('update public.drivers set user_id = $2 where id = $1', [otherDriver, otherUser]);
  });

  afterAll(() => db.close());

  /** A trip that departed two hours ago. */
  beforeEach(async () => {
    const [model] = await db.admin<Json>('select customer_id, vehicle_id, origin, destination, cargo from public.trips where organization_id = $1 limit 1', [org]);
    await db.admin(`update public.trips set status = 'delivered' where driver_id = $1 and status in ('in_transit', 'delayed')`, [driverId]);
    trip = await db.as(dispatcher, (s) =>
      s.value<string>('select public.create_trip($1)', [
        {
          ...model,
          organization_id: org,
          reference: `G-${++sequence}`,
          driver_id: driverId,
          planned_distance_km: 300,
          revenue_amount: 0,
          revenue_currency: 'MZN',
          planned_departure: '2026-12-20T06:00:00Z',
          planned_arrival: '2026-12-20T16:00:00Z',
        },
      ]),
    );
    await db.admin(`update public.trips set created_at = now() - interval '1 day' where id = $1`, [trip]);
    await step('accept', ago(180));
    await step('ready', ago(150));
  });
  const depart = async () => expect(await step('depart', ago(120))).toEqual({ result: 'accepted' });

  it('keeps a position of the road, once', async () => {
    await depart();
    const sent = position();
    expect(await send(sent)).toEqual({ result: 'accepted' });
    expect(await send(sent)).toEqual({ result: 'duplicate' });
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ organization_id: org, driver_id: driverId, latitude: -19.2097, longitude: 33.9333, accuracy_m: 18, speed_kmh: 72, heading_deg: 12 });
    expect(new Date(rows[0]['recorded_at']).toISOString()).toBe(sent['fixedAt']);
  });

  it('keeps nothing from before the departure or after the arrival', async () => {
    expect(await send(position())).toEqual(NOT_KEPT);
    await depart();
    expect(await send(position({ recordedAt: ago(121) }))).toEqual(NOT_KEPT);
    expect(await step('arrive', ago(30))).toEqual({ result: 'accepted' });
    expect(await send(position({ recordedAt: ago(29), fixedAt: ago(29) }))).toEqual(NOT_KEPT);
    // Recorded on the road without a signal, and sent after the delivery.
    expect(await send(position({ recordedAt: ago(40), fixedAt: ago(40) }))).toEqual({ result: 'accepted' });
    expect(await step('deliver', ago(10))).toEqual({ result: 'accepted' });
    expect(await send(position({ recordedAt: ago(50), fixedAt: ago(50) }))).toEqual({ result: 'accepted' });
    expect(await send(position({ recordedAt: ago(5), fixedAt: ago(5) }))).toEqual(NOT_KEPT);
    expect(await stored()).toHaveLength(2);
  });

  it('keeps nothing of a trip that is not, or no longer, theirs', async () => {
    await depart();
    expect(await send(position(), otherUser)).toEqual(NOT_KEPT);
    expect(await send(position({ tripId: randomUUID() }))).toEqual(NOT_KEPT);
    expect(await send(position({ tripId: null }))).toEqual(NOT_KEPT);
    await db.admin(`update public.trips set driver_id = $2 where id = $1`, [trip, otherDriver]);
    expect(await send(position())).toEqual(NOT_KEPT);
    expect(await stored()).toHaveLength(0);
  });

  it('corrects a wrong clock and leaves out a speed that makes no sense', async () => {
    await depart();
    expect(await send(position({ recordedAt: ago(-600), fixedAt: ago(-600), speedKmh: -1, headingDeg: null }))).toEqual({ result: 'accepted' });
    expect(await send(position({ recordedAt: ago(119), fixedAt: ago(125) }))).toEqual({ result: 'accepted' });
    const [first, last] = await stored();
    expect(Date.parse(first['recorded_at'])).toBeGreaterThanOrEqual(Date.parse(ago(121)));
    expect(Date.parse(last['recorded_at'])).toBeLessThanOrEqual(Date.now() + 1000);
    expect(last).toMatchObject({ speed_kmh: null, heading_deg: null });
  });

  it('refuses what is not a position', async () => {
    await depart();
    for (const wrong of [{ latitude: 91 }, { longitude: -181 }, { latitude: null }, { accuracyM: -1 }, { accuracyM: undefined }, { id: null }, { latitude: 'NaN' }]) {
      expect(await send(position(wrong)), JSON.stringify(wrong)).toEqual({ result: 'rejected', code: 'invalidOperation' });
    }
    expect(await stored()).toHaveLength(0);
  });

  it('waits while the company cannot record changes', async () => {
    await depart();
    await db.admin(`update public.subscriptions set status = 'cancelled' where organization_id = $1`, [org]);
    try {
      expect(await send(position())).toEqual({ result: 'retryable', code: 'companyReadOnly' });
    } finally {
      await db.admin(`update public.subscriptions set status = 'trial' where organization_id = $1`, [org]);
    }
  });

  it('is read by the company only, and written by nobody else', async () => {
    await depart();
    await send(position({ recordedAt: ago(60), fixedAt: ago(60), latitude: -20 }));
    const latest = position({ recordedAt: ago(5), fixedAt: ago(5), latitude: -19 });
    await send(latest);
    await send(position({ recordedAt: ago(30), fixedAt: ago(30), latitude: -19.5 }));

    const read = (user: string, table: string) => db.as(user, (s) => s.query<Json>(`select id, latitude from public.${table} where trip_id = $1`, [trip]));
    expect(await read(dispatcher, 'trip_positions')).toHaveLength(3);
    expect(await read(dispatcher, 'trip_last_positions')).toEqual([{ id: latest['id'], latitude: -19 }]);
    for (const user of [foreigner, driverUser, otherUser]) {
      expect(await read(user, 'trip_positions')).toHaveLength(0);
      expect(await read(user, 'trip_last_positions')).toHaveLength(0);
    }
    for (const change of ['delete from public.trip_positions', 'update public.trip_positions set latitude = 0']) {
      expect((await db.denied(owner, change)).message).toMatch(/permission denied/);
    }
    expect((await db.denied(owner, 'select public.driver_submit_position($1)', [position()])).message).toContain('no driver access');
  });

  it('is deleted after 90 days, and together with the trip', async () => {
    await depart();
    await send(position());
    await send(position());
    const [{ id }] = await stored();
    await db.admin(`update public.trip_positions set recorded_at = now() - interval '91 days' where id = $1`, [id]);
    const [{ result }] = await db.admin<{ result: Json }>('select private.run_retention() as result');
    expect(result['trip_positions']).toBe(1);
    expect(await stored()).toHaveLength(1);
    await db.admin('delete from public.trips where id = $1', [trip]);
    expect(await stored()).toHaveLength(0);
  });
});
