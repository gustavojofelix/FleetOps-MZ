import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

type Json = Record<string, any>;

describe('proof of delivery recorded by the driver', () => {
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

  const SIGNATURE = 'signature-att-1.png';
  const PHOTO = 'photo-att-2.jpg';
  const delivery = (extra: Json = {}): Json => ({
    id: randomUUID(),
    tripId: trip,
    outcome: 'full',
    receiverName: 'Rui Nhantumbo',
    receiverRole: 'Fiel de armazém',
    notes: '',
    location: 'Portão 2',
    deliveredAt: new Date(Date.now() - 600_000).toISOString(),
    signatureFileName: SIGNATURE,
    photoFileNames: [PHOTO],
    ...extra,
  });
  const failed = (extra: Json = {}): Json =>
    delivery({ outcome: 'failed', failureReason: 'siteClosed', receiverName: '', signatureFileName: null, notes: 'Armazém fechado', ...extra });
  const submit = (sent: Json, user = driverUser) => db.as(user, (s) => s.value<Json>('select public.driver_submit_delivery($1)', [sent]));
  const confirm = (id: string, user = driverUser) => db.as(user, (s) => s.value<Json>('select public.driver_confirm_delivery_files($1)', [id]));
  const mine = (user = driverUser) => db.as(user, (s) => s.value<Json[]>('select public.driver_deliveries()'));
  const stored = async (id: string) => (await db.admin<Json>('select * from public.deliveries where id = $1', [id]))[0];
  const step = (action: string, user = driverUser) =>
    db.as(user, (s) => s.value<Json>('select public.driver_apply_operation($1)', [{ id: `op-${++sequence}`, tripId: trip, action, occurredAt: new Date().toISOString() }]));
  const notice = async (id: string) => (await db.admin<Json>('select * from public.notifications where dedupe_key = $1', [`delivery:${id}`]))[0];
  const path = (id: string, file = SIGNATURE, kind = 'deliveries', organization = org) => `${organization}/${kind}/${id}/${file}`;
  const INSERT_FILE = `insert into storage.objects (bucket_id, name) values ('files', $1)`;
  const upload = (name: string, user = driverUser) => db.as(user, (s) => s.query(INSERT_FILE, [name]));
  const refused = async (name: string, user = driverUser) => expect((await db.denied(user, INSERT_FILE, [name])).message).toContain('row-level security');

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
    [driverId, otherDriver] = drivers.map((row) => row.id);
    driverUser = await db.createUser('258840000001@drivers.test');
    otherUser = await db.createUser('258840000002@drivers.test');
    await db.admin('update public.drivers set user_id = $2 where id = $1', [driverId, driverUser]);
    await db.admin('update public.drivers set user_id = $2 where id = $1', [otherDriver, otherUser]);
  });

  afterAll(() => db.close());

  /** A trip of the driver that arrived at its destination. */
  beforeEach(async () => {
    const [model] = await db.admin<Json>('select customer_id, vehicle_id, origin, destination, cargo from public.trips where organization_id = $1 limit 1', [org]);
    // Earlier trips must not keep the truck or the driver busy.
    await db.admin(`update public.trips set status = 'delivered' where driver_id = $1 and status in ('in_transit', 'delayed')`, [driverId]);
    trip = await db.as(dispatcher, (s) =>
      s.value<string>('select public.create_trip($1)', [
        {
          ...model,
          organization_id: org,
          reference: `P-${++sequence}`,
          driver_id: driverId,
          planned_distance_km: 300,
          revenue_amount: 0,
          revenue_currency: 'MZN',
          planned_departure: '2026-12-20T06:00:00Z',
          planned_arrival: '2026-12-20T16:00:00Z',
        },
      ]),
    );
    await db.admin(`update public.trips set created_at = now() - interval '3 days' where id = $1`, [trip]);
    for (const action of ['accept', 'ready', 'depart', 'arrive']) expect(await step(action), action).toEqual({ result: 'accepted' });
    await db.admin(`update public.trips set actual_departure = now() - interval '1 day', driver_step_at = now() - interval '1 hour' where id = $1`, [trip]);
  });

  it('records who received the goods, next to the step that delivers the trip', async () => {
    const sent = delivery();
    expect(await submit(sent)).toEqual({ result: 'accepted', receivedFiles: [] });
    expect(await step('deliver')).toEqual({ result: 'accepted' });

    expect(await stored(sent['id'])).toMatchObject({
      organization_id: org,
      trip_id: trip,
      driver_id: driverId,
      outcome: 'full',
      failure_reason: null,
      receiver_name: 'Rui Nhantumbo',
      receiver_role: 'Fiel de armazém',
      location: 'Portão 2',
      received_files: [],
    });
    expect((await stored(sent['id']))['delivered_at'].toISOString()).toBe(sent['deliveredAt']);
    expect((await mine())[0]).toMatchObject({ id: sent['id'], tripId: trip, signatureFileName: SIGNATURE, photoFileNames: [PHOTO], receivedFiles: [] });
    expect(await db.admin('select status from public.trips where id = $1', [trip])).toEqual([{ status: 'delivered' }]);
    expect(await notice(sent['id'])).toBeUndefined();
  });

  it('takes the proof after the step, also when dispatch closed the trip first', async () => {
    await db.as(dispatcher, (s) => s.query(`select public.change_trip_status($1, 'delivered')`, [trip]));
    expect(await step('deliver')).toEqual({ result: 'accepted', code: 'alreadyDone' });
    expect(await submit(delivery())).toMatchObject({ result: 'accepted' });
  });

  it('recognises a delivery sent twice and allows only one per trip', async () => {
    const sent = delivery();
    await submit(sent);
    expect(await submit({ ...sent, receiverName: 'Outro' })).toEqual({ result: 'duplicate', receivedFiles: [] });
    expect((await stored(sent['id']))['receiver_name']).toBe('Rui Nhantumbo');
    expect(await submit(delivery())).toEqual({ result: 'conflict', code: 'deliveryExists' });
  });

  it('tells dispatch about a failed delivery and leaves the trip at the destination', async () => {
    const first = failed({ location: '' });
    expect(await submit(first)).toMatchObject({ result: 'accepted' });
    await submit(first);
    expect(await submit(failed({ failureReason: 'refusedByReceiver' }))).toMatchObject({ result: 'accepted' });

    expect(await db.admin('select status, driver_step from public.trips where id = $1', [trip])).toEqual([{ status: 'in_transit', driver_step: 'arrived' }]);
    const events = await db.admin<Json>(`select e.*, t.destination ->> 'city' as city from public.trip_events e join public.trips t on t.id = e.trip_id where e.trip_id = $1 and driver_action = 'deliver_failed'`, [trip]);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ type: 'note', status: null, note: 'Armazém fechado' });
    expect(events.some((event) => event['location'] === event['city'])).toBe(true);
    expect(await notice(first['id'])).toMatchObject({
      severity: 'warning',
      title_key: 'notifications.messages.deliveryFailed.title',
      params: { reason: 'Armazém fechado' },
      link: ['/trips', trip],
    });

    // The next attempt succeeds.
    expect(await submit(delivery())).toMatchObject({ result: 'accepted' });
    expect((await mine()).filter((d) => d['tripId'] === trip)).toHaveLength(3);
  });

  it('tells the office when goods are missing', async () => {
    const sent = delivery({ outcome: 'partial', notes: 'Faltam 3 sacos' });
    await submit(sent);
    expect(await notice(sent['id'])).toMatchObject({ title_key: 'notifications.messages.deliveryPartial.title', params: { reason: 'Faltam 3 sacos' } });
  });

  it('refuses what is not a delivery', async () => {
    const code = async (sent: Json) => (await submit(sent))['code'];
    expect(await code(delivery({ outcome: 'lost' }))).toBe('deliveryInvalid');
    expect(await code(delivery({ receiverName: ' ' }))).toBe('deliveryInvalid');
    expect(await code(failed({ failureReason: null }))).toBe('deliveryInvalid');
    expect(await code(delivery({ signatureFileName: '../logo.png' }))).toBe('deliveryInvalid');
    expect(await code(delivery({ photoFileNames: ['photo-a/b.jpg'] }))).toBe('deliveryInvalid');
    expect(await code(delivery({ photoFileNames: Array.from({ length: 11 }, (_, i) => `photo-${i}.jpg`) }))).toBe('deliveryInvalid');
    expect(await code(delivery({ id: null }))).toBe('invalidOperation');
    expect(await submit(delivery({ signatureFileName: null, photoFileNames: null }))).toMatchObject({ result: 'accepted' });
  });

  it('does not trust the clock of the phone', async () => {
    const early = delivery({ deliveredAt: '2020-01-01T00:00:00Z', outcome: 'failed', failureReason: 'other', notes: 'x' });
    const late = delivery({ deliveredAt: '2031-01-01T00:00:00Z' });
    await submit(early);
    await submit(late);
    const [{ ok }] = await db.admin<{ ok: boolean }>(
      `select bool_and(d.delivered_at between t.actual_departure and now()) as ok from public.deliveries d join public.trips t on t.id = d.trip_id where d.trip_id = $1`,
      [trip],
    );
    expect(ok).toBe(true);
  });

  it('keeps every driver and company apart', async () => {
    const sent = delivery();
    expect(await submit(sent, otherUser)).toEqual({ result: 'conflict', code: 'tripNotAssigned' });
    expect(await submit(delivery({ tripId: randomUUID() }))).toEqual({ result: 'conflict', code: 'tripNotAssigned' });
    await submit(sent);
    expect(await submit(sent, otherUser)).toEqual({ result: 'rejected', code: 'invalidOperation' });
    expect(await confirm(sent['id'], otherUser)).toEqual({ result: 'rejected', code: 'invalidOperation' });
    expect((await mine(otherUser)).some((d) => d['id'] === sent['id'])).toBe(false);

    const read = `select count(*)::int from public.deliveries where id = $1`;
    expect(await db.as(dispatcher, (s) => s.value<number>(read, [sent['id']]))).toBe(1);
    expect(await db.as(foreigner, (s) => s.value<number>(read, [sent['id']]))).toBe(0);
    expect(await db.as(driverUser, (s) => s.value<number>(read, [sent['id']]))).toBe(0);
    expect((await db.denied(null, 'select * from public.deliveries')).message).toContain('permission denied');
    expect((await db.denied(null, 'select public.driver_deliveries()')).message).toContain('permission denied');
    expect((await db.denied(owner, 'select public.driver_deliveries()')).message).toContain('no driver access');
    expect((await db.denied(owner, 'select public.driver_submit_delivery($1)', [delivery()])).message).toContain('no driver access');
    expect((await db.denied(owner, 'select public.driver_confirm_delivery_files($1)', [sent['id']])).message).toContain('no driver access');
  });

  it('takes the proof of the driver who was there, also after the trip changed hands', async () => {
    await db.admin('update public.trips set driver_id = $2 where id = $1', [trip, otherDriver]);
    expect(await submit(delivery())).toMatchObject({ result: 'accepted' });
  });

  it('is evidence: not even the owner changes or deletes it', async () => {
    const sent = delivery();
    await submit(sent);
    for (const sql of [`update public.deliveries set receiver_name = 'x'`, 'delete from public.deliveries', `insert into public.deliveries (id) values (gen_random_uuid())`]) {
      expect((await db.denied(owner, sql)).message).toContain('permission denied');
      expect((await db.denied(driverUser, sql)).message).toContain('permission denied');
    }
  });

  describe('signature and photos', () => {
    it('shows each file to the office once it is stored', async () => {
      const sent = delivery();
      await submit(sent);
      expect(await confirm(sent['id'])).toEqual({ result: 'accepted', receivedFiles: [] });
      await upload(path(sent['id'], PHOTO));
      expect(await confirm(sent['id'])).toEqual({ result: 'accepted', receivedFiles: [PHOTO] });
      await upload(path(sent['id']));
      expect(await confirm(sent['id'])).toEqual({ result: 'accepted', receivedFiles: [SIGNATURE, PHOTO] });
      expect(await submit(sent)).toEqual({ result: 'duplicate', receivedFiles: [SIGNATURE, PHOTO] });

      const files = (user: string) => db.as(user, (s) => s.query('select name from storage.objects where name like $1', [`%/${sent['id']}/%`]));
      expect(await files(dispatcher)).toHaveLength(2);
      expect(await files(driverUser)).toHaveLength(2);
      expect(await files(otherUser)).toEqual([]);
      expect(await files(foreigner)).toEqual([]);
    });

    it('takes only the files the delivery names, from its own driver, and keeps them', async () => {
      const sent = delivery();
      await submit(sent);
      await refused(path(sent['id']), otherUser);
      await refused(path(sent['id']), owner);
      await refused(path(sent['id'], 'signature-att-9.png'));
      await refused(path(sent['id'], 'photo-att-9.jpg'));
      await refused(`${path(sent['id'])}/x`);
      await refused(path(sent['id'], SIGNATURE, 'documents'));
      await refused(path(sent['id'], SIGNATURE, 'deliveries', randomUUID()));
      await refused(path(randomUUID()));

      await upload(path(sent['id']));
      for (const user of [driverUser, owner]) {
        await db.as(user, (s) => s.query('delete from storage.objects where name = $1', [path(sent['id'])]));
        await db.as(user, (s) => s.query(`update storage.objects set name = 'x' where name = $1`, [path(sent['id'])]));
      }
      expect(await db.admin('select 1 from storage.objects where name = $1', [path(sent['id'])])).toHaveLength(1);
    });
  });

  it('keeps what was recorded for later while the company is read-only', async () => {
    const before = delivery();
    await submit(before);
    await db.admin(`update public.subscriptions set status = 'cancelled' where organization_id = $1`, [org]);
    try {
      expect(await submit(failed())).toEqual({ result: 'retryable', code: 'companyReadOnly' });
      await refused(path(before['id']));
    } finally {
      await db.admin(`update public.subscriptions set status = 'trial' where organization_id = $1`, [org]);
    }
  });

  it('answers nothing to a driver whose access was taken away', async () => {
    await db.admin(`update public.drivers set status = 'inactive' where user_id = $1`, [otherUser]);
    expect((await db.denied(otherUser, 'select public.driver_deliveries()')).message).toContain('no driver access');
    expect((await db.denied(otherUser, 'select public.driver_submit_delivery($1)', [delivery()])).message).toContain('no driver access');
  });
});
