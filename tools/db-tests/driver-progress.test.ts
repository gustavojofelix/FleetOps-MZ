import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

type Json = Record<string, any>;

describe('trip progress recorded by the driver', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let dispatcher: string;
  let driverId: string;
  let driverUser: string;
  let otherDriver: string;
  let otherUser: string;
  let trip: string;
  let sequence = 0;

  const send = (action: string, extra: Json = {}, user = driverUser) =>
    db.as(user, (s) => s.value<Json>('select public.driver_apply_operation($1)', [{ id: `op-${++sequence}`, tripId: trip, action, occurredAt: new Date().toISOString(), ...extra }]));
  const stored = async () => (await db.admin<Json>('select * from public.trips where id = $1', [trip]))[0];
  const events = () => db.admin<Json>('select * from public.trip_events where trip_id = $1 and driver_action is not null order by created_at, occurred_at', [trip]);
  const dispatch = (status: string) => db.as(dispatcher, (s) => s.query('select public.change_trip_status($1, $2)', [trip, status]));
  const upTo = async (...actions: string[]) => {
    for (const action of actions) expect(await send(action), action).toEqual({ result: 'accepted' });
  };

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    await db.as(owner, (s) => s.query('select public.seed_demo_data()'));
    dispatcher = await db.addMember(org, 'dispatcher', 'dispatch@alfa.test');
    const drivers = await db.admin<{ id: string }>(
      `select d.id from public.drivers d where d.organization_id = $1 and d.status = 'active'
         and not exists (select 1 from public.trips t where t.driver_id = d.id and t.status in ('in_transit', 'delayed')) limit 2`,
      [org],
    );
    [driverId, otherDriver] = drivers.map((row) => row.id);
    driverUser = await db.createUser('258840000001@drivers.test');
    otherUser = await db.createUser('258840000002@drivers.test');
    await db.admin('update public.drivers set user_id = $2 where id = $1', [driverId, driverUser]);
    await db.admin('update public.drivers set user_id = $2 where id = $1', [otherDriver, otherUser]);
  });

  afterAll(() => db.close());

  /** A new planned trip of the driver, created three days ago. */
  beforeEach(async () => {
    const [model] = await db.admin<Json>('select customer_id, vehicle_id, origin, destination, cargo from public.trips where organization_id = $1 limit 1', [org]);
    trip = await db.as(dispatcher, (s) =>
      s.value<string>('select public.create_trip($1)', [
        {
          ...model,
          organization_id: org,
          reference: `T-${++sequence}`,
          driver_id: driverId,
          planned_distance_km: 300,
          revenue_amount: 0,
          revenue_currency: 'MZN',
          planned_departure: '2026-12-20T06:00:00Z',
          planned_arrival: '2026-12-20T16:00:00Z',
          // Not the company's to say.
          driver_step: 'arrived',
        },
      ]),
    );
    await db.admin(`update public.trips set created_at = now() - interval '3 days' where id = $1`, [trip]);
  });

  it('takes a trip from assigned to completed', async () => {
    expect((await stored())['driver_step']).toBeNull();

    await upTo('accept');
    expect(await stored()).toMatchObject({ status: 'planned', driver_step: 'accepted' });
    await upTo('ready');
    expect(await stored()).toMatchObject({ status: 'preparing', driver_step: 'ready_to_depart' });
    await upTo('depart');
    expect(await stored()).toMatchObject({ status: 'in_transit', driver_step: null });
    expect((await stored())['actual_departure']).toBeTruthy();
    expect(await db.admin('select status from public.drivers where id = $1', [driverId])).toEqual([{ status: 'on_trip' }]);

    await send('delay', { note: 'Fila na fronteira', location: 'Machipanda' });
    expect(await stored()).toMatchObject({ status: 'delayed', delay_reason: 'Fila na fronteira' });
    await upTo('arrive');
    expect(await stored()).toMatchObject({ status: 'in_transit', driver_step: 'arrived', actual_arrival: null });
    const arrivedAt = (await stored())['driver_step_at'];
    await upTo('deliver');
    expect(await stored()).toMatchObject({ status: 'delivered', driver_step: null, actual_arrival: arrivedAt, actual_distance_km: 300 });
    expect(await send('complete', { endOdometerKm: 120_450 })).toEqual({ result: 'accepted' });
    expect(await stored()).toMatchObject({ status: 'completed', end_odometer_km: 120_450 });

    expect((await events()).map((e) => [e['driver_action'], e['type'], e['status']])).toEqual([
      ['accept', 'note', null],
      ['ready', 'status_change', 'preparing'],
      ['depart', 'status_change', 'in_transit'],
      ['delay', 'delay', 'delayed'],
      ['arrive', 'status_change', 'in_transit'],
      ['deliver', 'status_change', 'delivered'],
      ['complete', 'status_change', 'completed'],
    ]);
    expect((await events())[3]).toMatchObject({ location: 'Machipanda', note: 'Fila na fronteira', created_by: driverUser });
  });

  it('keeps the time things happened, within reason', async () => {
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    await send('accept', { occurredAt: hoursAgo(6) });
    await send('ready', { occurredAt: hoursAgo(5) });
    const departed = hoursAgo(4);
    await send('depart', { occurredAt: departed });
    expect(new Date((await stored())['actual_departure']).toISOString()).toBe(departed);
    // A clock running ahead, or behind the departure.
    await send('arrive', { occurredAt: '2031-01-01T00:00:00Z' });
    expect(new Date((await stored())['driver_step_at']).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('applies an operation sent twice only once', async () => {
    const operation = { id: 'op-repeated', occurredAt: new Date().toISOString() };
    expect(await send('accept', operation)).toEqual({ result: 'accepted' });
    expect(await send('accept', operation)).toEqual({ result: 'duplicate' });
    expect(await events()).toHaveLength(1);
  });

  it('accepts what dispatch already recorded, without a second event', async () => {
    await upTo('accept', 'ready');
    await dispatch('in_transit');
    expect(await send('depart')).toEqual({ result: 'accepted', code: 'alreadyDone' });
    expect((await events()).map((e) => e['driver_action'])).toEqual(['accept', 'ready']);
  });

  it('answers a conflict when the trip no longer allows the step', async () => {
    expect(await send('depart')).toEqual({ result: 'conflict', code: 'tripChanged' });
    await upTo('accept', 'ready');
    await dispatch('planned');
    expect((await stored())['driver_step']).toBeNull();
    expect(await send('depart')).toEqual({ result: 'conflict', code: 'tripChanged' });
    await dispatch('cancelled');
    expect(await send('accept')).toEqual({ result: 'conflict', code: 'tripCancelled' });
    expect((await stored())['status']).toBe('cancelled');
  });

  it('lets the driver say they cannot take the trip, and tells dispatch', async () => {
    await send('decline', { note: 'Estou doente' });
    expect(await stored()).toMatchObject({ status: 'planned', driver_decline_reason: 'Estou doente' });
    const notices = await db.as(dispatcher, (s) => s.query<Json>(`select * from public.notifications where title_key like '%tripDeclined%' and link ->> 1 = $1`, [trip]));
    expect(notices).toHaveLength(1);
    expect(notices[0]['params']).toMatchObject({ reason: 'Estou doente' });
    const [audit] = await db.admin<Json>(`select changed_by_name from public.audit_log where record_id = $1 and changes ? 'driver_decline_reason'`, [trip]);
    expect(audit['changed_by_name']).toBeTruthy();
    // Changing their mind.
    await upTo('accept');
    expect(await stored()).toMatchObject({ driver_step: 'accepted', driver_decline_reason: null });
  });

  it('starts over for a new driver and refuses the previous one', async () => {
    await upTo('accept');
    await db.as(dispatcher, (s) => s.query('update public.trips set driver_id = $2 where id = $1', [trip, otherDriver]));
    expect((await stored())['driver_step']).toBeNull();
    expect(await send('ready')).toEqual({ result: 'conflict', code: 'tripNotAssigned' });
    expect(await send('accept', {}, otherUser)).toEqual({ result: 'accepted' });
  });

  it('keeps the acceptance while dispatch prepares the trip, and the arrival when dispatch confirms the delivery', async () => {
    await upTo('accept');
    await dispatch('preparing');
    expect((await stored())['driver_step']).toBe('accepted');
    await upTo('ready', 'depart', 'arrive');
    const arrivedAt = (await stored())['driver_step_at'];
    await db.as(dispatcher, (s) => s.query(`update public.trips set status = 'delivered' where id = $1`, [trip]));
    expect((await stored())['actual_arrival']).toEqual(arrivedAt);
    await dispatch('in_transit');
  });

  it('does not let the company write the steps of the driver', async () => {
    await db.as(owner, (s) => s.query(`update public.trips set driver_step = 'arrived', driver_decline_reason = 'x' where id = $1`, [trip]));
    expect(await stored()).toMatchObject({ driver_step: null, driver_decline_reason: null });
  });

  it('refuses wrong data and waits while the company cannot change data', async () => {
    expect(await send('fly')).toEqual({ result: 'rejected', code: 'unknownAction' });
    await upTo('accept', 'ready', 'depart', 'arrive', 'deliver');
    expect(await send('complete', { endOdometerKm: -5 })).toEqual({ result: 'rejected', code: 'endOdometerInvalid' });

    await db.admin(`update public.subscriptions set status = 'cancelled' where organization_id = $1`, [org]);
    const answer = await send('complete');
    await db.admin(`update public.subscriptions set status = 'trial' where organization_id = $1`, [org]);
    expect(answer).toEqual({ result: 'retryable', code: 'companyReadOnly' });
  });

  it('is only for drivers with access', async () => {
    const call = `select public.driver_apply_operation('{"id":"x","action":"accept"}')`;
    expect((await db.denied(owner, call)).message).toMatch(/no driver access/);
    expect((await db.denied(null, call)).message).toMatch(/permission denied/);
    expect((await db.denied(driverUser, 'select * from private.driver_operations')).message).toMatch(/permission denied/);
  });

  it('gives the driver back what they recorded', async () => {
    await upTo('accept');
    const trips = await db.as(driverUser, (s) => s.value<Json[]>('select public.driver_trips()'));
    expect(trips.find((t) => t['id'] === trip)).toMatchObject({ status: 'planned', driverStep: 'accepted', declineReason: null, endOdometerKm: null });
  });
});
