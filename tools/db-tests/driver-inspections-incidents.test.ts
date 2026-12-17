import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

type Json = Record<string, any>;

describe('inspections and incidents recorded by the driver', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let dispatcher: string;
  let finance: string;
  let foreigner: string;
  let foreignVehicle: string;
  let driverId: string;
  let driverUser: string;
  let otherDriver: string;
  let otherUser: string;
  let vehicle: string;
  let trip: string;
  let sequence = 0;

  const PHOTO = 'photo-att-1.jpg';
  const call = (name: string, user: string, ...args: unknown[]) =>
    db.as(user, (s) => s.value<Json>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args));
  const incident = (extra: Json = {}): Json => ({
    id: randomUUID(),
    tripId: trip,
    vehicleId: vehicle,
    type: 'breakdown',
    severity: 'medium',
    description: 'Fuga de ar no travão do reboque',
    immediateAction: 'Parado na berma',
    location: 'EN1, Inchope',
    occurredAt: new Date(Date.now() - 600_000).toISOString(),
    stopsTrip: false,
    photoFileNames: [PHOTO],
    ...extra,
  });
  const item = (code: string, result: string, extra: Json = {}): Json => ({ code, category: 'brakes', safetyCritical: false, result, notes: '', photoFileNames: [], ...extra });
  const inspection = (extra: Json = {}): Json => ({
    id: randomUUID(),
    tripId: trip,
    vehicleId: vehicle,
    trailerId: null,
    type: 'preTrip',
    startedAt: new Date(Date.now() - 900_000).toISOString(),
    submittedAt: new Date().toISOString(),
    odometerKm: 0,
    items: [item('tyres', 'pass'), item('mirrors', 'na')],
    generalNotes: '',
    ...extra,
  });
  const failing = (extra: Json = {}): Json =>
    inspection({ items: [item('brakes', 'fail', { safetyCritical: true, notes: 'Sem pressão', photoFileNames: [PHOTO] }), item('tyres', 'pass')], ...extra });
  const report = (sent: Json, user = driverUser) => call('driver_submit_incident', user, sent);
  const inspect = (sent: Json, user = driverUser) => call('driver_submit_inspection', user, sent);
  const confirm = (kind: string, id: string, user = driverUser) => call('driver_confirm_report_files', user, kind, id);
  const step = (action: string, extra: Json = {}, user = driverUser) =>
    call('driver_apply_operation', user, { id: `op-${++sequence}`, tripId: trip, action, occurredAt: new Date().toISOString(), ...extra });
  const row = async (table: string, id: string) => (await db.admin<Json>(`select * from public.${table} where id = $1`, [id]))[0];
  const tripNow = () => row('trips', trip);
  const myTrip = async () => ((await call('driver_trips', driverUser)) as Json[]).find((t) => t['id'] === trip)!;
  const notice = async (key: string) => (await db.admin<Json>('select * from public.notifications where dedupe_key = $1', [key]))[0];
  const events = () => db.admin<Json>('select * from public.trip_events where trip_id = $1 and driver_action is not null order by created_at', [trip]);
  const path = (kind: string, id: string, file = PHOTO, organization = org) => `${organization}/${kind}/${id}/${file}`;
  const INSERT_FILE = `insert into storage.objects (bucket_id, name) values ('files', $1)`;
  const upload = (name: string, user = driverUser) => db.as(user, (s) => s.query(INSERT_FILE, [name]));
  const refused = async (name: string, user = driverUser) => expect((await db.denied(user, INSERT_FILE, [name])).message).toContain('row-level security');

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    const foreign = await db.createOrganization('Beta Cargas', 'owner@beta.test');
    foreigner = foreign.ownerId;
    await db.as(owner, (s) => s.query('select public.seed_demo_data()'));
    await db.as(foreigner, (s) => s.query('select public.seed_demo_data()'));
    [{ id: foreignVehicle }] = await db.admin<{ id: string }>('select id from public.vehicles where organization_id = $1 limit 1', [foreign.organizationId]);
    dispatcher = await db.addMember(org, 'dispatcher', 'dispatch@alfa.test');
    finance = await db.addMember(org, 'finance', 'finance@alfa.test');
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

  /** A trip the driver accepted. */
  beforeEach(async () => {
    const [model] = await db.admin<Json>('select customer_id, vehicle_id, origin, destination, cargo from public.trips where organization_id = $1 limit 1', [org]);
    vehicle = model['vehicle_id'];
    await db.admin(`update public.trips set status = 'delivered' where driver_id = $1 and status in ('in_transit', 'delayed')`, [driverId]);
    trip = await db.as(dispatcher, (s) =>
      s.value<string>('select public.create_trip($1)', [
        {
          ...model,
          organization_id: org,
          reference: `I-${++sequence}`,
          driver_id: driverId,
          planned_distance_km: 300,
          revenue_amount: 0,
          revenue_currency: 'MZN',
          planned_departure: '2026-12-20T06:00:00Z',
          planned_arrival: '2026-12-20T16:00:00Z',
        },
      ]),
    );
    await step('accept');
  });
  const onTheRoad = async () => {
    for (const action of ['ready', 'depart']) expect(await step(action), action).toEqual({ result: 'accepted' });
  };

  describe('the trip', () => {
    it('is held back by a failed inspection until the truck passes', async () => {
      await step('ready');
      expect(await step('inspection_failed')).toEqual({ result: 'accepted' });
      expect(await tripNow()).toMatchObject({ status: 'preparing', driver_step: 'accepted', driver_block: 'inspection' });
      expect(await myTrip()).toMatchObject({ block: 'inspection', driverStep: 'accepted', inspectionRequired: false });
      expect((await events()).at(-1)).toMatchObject({ type: 'note', status: null, driver_action: 'inspection_failed' });

      await inspect(inspection());
      expect(await tripNow()).toMatchObject({ driver_step: 'accepted', driver_block: null, driver_block_at: null });
      expect(await step('ready')).toEqual({ result: 'accepted' });
    });

    it('is not released by an inspection from before the failure, or of another truck', async () => {
      await step('inspection_failed');
      await inspect(inspection({ submittedAt: new Date(Date.now() - 3_600_000).toISOString() }));
      const [{ id: another }] = await db.admin<{ id: string }>('select id from public.vehicles where organization_id = $1 and id <> $2 limit 1', [org, vehicle]);
      await inspect(inspection({ vehicleId: another }));
      await inspect(failing());
      expect(await tripNow()).toMatchObject({ driver_block: 'inspection' });

      await db.admin('update public.trips set vehicle_id = $2 where id = $1', [trip, another]);
      expect(await tripNow()).toMatchObject({ driver_block: null, driver_step: 'accepted' });
    });

    it('stops on the road for an incident and goes on afterwards', async () => {
      await onTheRoad();
      expect(await step('incident', { note: 'Pneu rebentado' })).toEqual({ result: 'accepted' });
      expect(await tripNow()).toMatchObject({ status: 'delayed', delay_reason: 'Pneu rebentado', driver_block: 'incident' });
      expect((await events()).at(-1)).toMatchObject({ type: 'delay', status: 'delayed', driver_action: 'incident', note: 'Pneu rebentado' });
      expect(await step('resume')).toEqual({ result: 'accepted' });
      expect(await tripNow()).toMatchObject({ status: 'in_transit', driver_block: null });
    });

    it('keeps its place when an incident happens in the yard or at the destination', async () => {
      await step('ready');
      const [{ driver_step_at: readyAt }] = await db.admin<Json>('select driver_step_at from public.trips where id = $1', [trip]);
      await step('incident');
      expect(await tripNow()).toMatchObject({ status: 'preparing', driver_step: 'ready_to_depart', driver_step_at: readyAt, driver_block: 'incident' });
      expect(await step('resume')).toEqual({ result: 'accepted' });
      expect(await tripNow()).toMatchObject({ status: 'preparing', driver_step: 'ready_to_depart', driver_step_at: readyAt, driver_block: null });
      expect(await step('resume')).toEqual({ result: 'conflict', code: 'tripChanged' });

      for (const action of ['depart', 'arrive', 'incident']) await step(action);
      expect(await tripNow()).toMatchObject({ status: 'in_transit', driver_step: 'arrived', driver_block: 'incident' });
      await step('resume');
      expect(await step('deliver')).toEqual({ result: 'accepted' });
    });

    it('takes neither out of turn', async () => {
      expect(await step('incident')).toEqual({ result: 'conflict', code: 'tripChanged' });
      await onTheRoad();
      expect(await step('inspection_failed')).toEqual({ result: 'conflict', code: 'tripChanged' });
    });

    it('is released by dispatch, and only by dispatch or the driver', async () => {
      await onTheRoad();
      await step('incident');
      await db.as(dispatcher, (s) => s.query(`update public.trips set driver_block = null, notes = 'x' where id = $1`, [trip]));
      expect(await tripNow()).toMatchObject({ driver_block: 'incident', notes: 'x' });
      await db.as(dispatcher, (s) => s.query(`select public.change_trip_status($1, 'in_transit')`, [trip]));
      expect(await tripNow()).toMatchObject({ driver_block: null });
      expect(await step('resume')).toEqual({ result: 'accepted', code: 'alreadyDone' });
    });

    it('needs an inspection when the company says so', async () => {
      await db.as(owner, (s) => s.query('update public.organizations set require_pre_trip_inspection = true where id = $1', [org]));
      expect(await myTrip()).toMatchObject({ inspectionRequired: true });
      await db.as(dispatcher, (s) => s.query('update public.organizations set require_pre_trip_inspection = false where id = $1', [org]));
      expect(await myTrip()).toMatchObject({ inspectionRequired: true });
      await db.admin('update public.organizations set require_pre_trip_inspection = false where id = $1', [org]);
    });
  });

  describe('incidents', () => {
    it('reach the office at once', async () => {
      const sent = incident();
      expect(await report(sent)).toEqual({ result: 'accepted', receivedFiles: [] });
      expect(await row('incidents', sent['id'])).toMatchObject({
        organization_id: org,
        reference: `INC-${sent['id'].slice(0, 6).toUpperCase()}`,
        trip_id: trip,
        vehicle_id: vehicle,
        driver_id: driverId,
        type: 'breakdown',
        severity: 'medium',
        description: 'Fuga de ar no travão do reboque',
        location: 'EN1, Inchope',
        status: 'open',
        source: 'driver',
        received_files: [],
      });
      expect((await events()).at(-1)).toMatchObject({ type: 'note', driver_action: 'incident', note: 'Fuga de ar no travão do reboque' });
      expect(await notice(`incident:${sent['id']}`)).toMatchObject({
        severity: 'warning',
        link: ['/incidents', sent['id']],
        params: { description: 'Fuga de ar no travão do reboque' },
      });
      const mine = (await call('driver_incidents', driverUser)) as Json[];
      expect(mine[0]).toMatchObject({ id: sent['id'], tripId: trip, photoFileNames: [PHOTO], receivedFiles: [], status: 'open', response: '' });
    });

    it('are critical notifications when they are serious, and one per report', async () => {
      const sent = incident({ severity: 'critical', stopsTrip: true });
      await report(sent);
      expect(await report({ ...sent, description: 'Outro texto' })).toEqual({ result: 'duplicate', receivedFiles: [] });
      expect(await row('incidents', sent['id'])).toMatchObject({ description: 'Fuga de ar no travão do reboque', stops_trip: true });
      expect(await notice(`incident:${sent['id']}`)).toMatchObject({ severity: 'critical' });
      // The step of the trip writes that one in the timeline.
      expect((await events()).some((event) => event['driver_action'] === 'incident')).toBe(false);
    });

    it('are kept when the trip is not the driver’s, or there is none', async () => {
      await db.admin('update public.trips set driver_id = $2 where id = $1', [trip, otherDriver]);
      const worked = incident();
      await report(worked);
      expect(await row('incidents', worked['id'])).toMatchObject({ trip_id: trip });
      const without = incident({ tripId: null, vehicleId: foreignVehicle });
      expect(await report(without)).toMatchObject({ result: 'accepted' });
      expect(await row('incidents', without['id'])).toMatchObject({ trip_id: null, vehicle_id: null });
      const unknown = incident({ tripId: randomUUID(), photoFileNames: null });
      expect(await report(unknown)).toMatchObject({ result: 'accepted' });
      expect(await row('incidents', unknown['id'])).toMatchObject({ trip_id: null, vehicle_id: vehicle, photo_file_names: [] });
      const [{ id: foreignTrip }] = await db.admin<{ id: string }>('select id from public.trips where organization_id <> $1 limit 1', [org]);
      const cross = incident({ tripId: foreignTrip });
      await report(cross);
      expect(await row('incidents', cross['id'])).toMatchObject({ trip_id: null, organization_id: org });
    });

    it('are refused when they are not one', async () => {
      const code = async (sent: Json) => (await report(sent))['code'];
      expect(await code(incident({ type: 'ufo' }))).toBe('incidentInvalid');
      expect(await code(incident({ severity: null }))).toBe('incidentInvalid');
      expect(await code(incident({ description: '  ' }))).toBe('incidentInvalid');
      expect(await code(incident({ photoFileNames: ['../logo.png'] }))).toBe('incidentInvalid');
      expect(await code(incident({ photoFileNames: Array.from({ length: 11 }, (_, i) => `photo-${i}.jpg`) }))).toBe('incidentInvalid');
      expect(await code(incident({ id: null }))).toBe('invalidOperation');
    });

    it('do not trust the clock of the phone', async () => {
      const late = incident({ occurredAt: '2031-01-01T00:00:00Z' });
      const early = incident({ occurredAt: '2010-01-01T00:00:00Z' });
      await report(late);
      await report(early);
      const [{ ok }] = await db.admin<{ ok: boolean }>(`select bool_and(occurred_at between now() - interval '61 days' and now()) as ok from public.incidents where id = any ($1)`, [
        [late['id'], early['id']],
      ]);
      expect(ok).toBe(true);
    });

    it('are answered by the office, and the driver reads the answer', async () => {
      const sent = incident();
      await report(sent);
      const answer = (user: string, sql: string, ...params: unknown[]) =>
        db.as(user, (s) => s.query(`update public.incidents set ${sql} where id = $1 returning id`, [sent['id'], ...params]));
      expect(await answer(dispatcher, `status = 'acknowledged', response = $2`, 'Mecânico a caminho')).toHaveLength(1);
      expect(await row('incidents', sent['id'])).toMatchObject({ status: 'acknowledged', acknowledged_by_name: 'dispatch@alfa.test', resolved_at: null });
      expect(((await call('driver_incidents', driverUser)) as Json[]).find((i) => i['id'] === sent['id'])).toMatchObject({ status: 'acknowledged', response: 'Mecânico a caminho' });

      await answer(owner, `status = 'resolved'`);
      const resolved = await row('incidents', sent['id']);
      expect(resolved).toMatchObject({ status: 'resolved', acknowledged_by_name: 'dispatch@alfa.test', resolved_by_name: 'Owner' });
      expect(resolved['resolved_at']).not.toBeNull();
      await answer(owner, `status = 'open'`);
      expect(await row('incidents', sent['id'])).toMatchObject({ acknowledged_at: null, resolved_at: null, resolved_by_name: '' });

      const audit = await db.admin<Json>(`select action, record_label from public.audit_log where table_name = 'incidents' and record_id = $1 order by changed_at`, [sent['id']]);
      expect(audit.map((entry) => entry['action'])).toEqual(['insert', 'update', 'update', 'update']);
      expect(audit[0]['record_label']).toMatch(/^INC-/);
    });

    it('are changed by nobody in what the driver recorded, nor by other roles', async () => {
      const sent = incident();
      await report(sent);
      for (const user of [owner, driverUser]) {
        for (const sql of [`update public.incidents set description = 'x'`, 'delete from public.incidents', `update public.inspections set general_notes = 'x'`, 'delete from public.inspections']) {
          expect((await db.denied(user, sql)).message, sql).toContain('permission denied');
        }
      }
      for (const user of [finance, foreigner, driverUser]) {
        expect(await db.as(user, (s) => s.query(`update public.incidents set status = 'resolved' where id = $1 returning id`, [sent['id']]))).toEqual([]);
      }
    });
  });

  describe('inspections', () => {
    it('keep the checklist, with the photos of each defect', async () => {
      const [{ odometer_km: before }] = await db.admin<Json>('select odometer_km from public.vehicles where id = $1', [vehicle]);
      const incidentId = randomUUID();
      const sent = failing({ odometerKm: before + 120, generalNotes: 'Oficina avisada', incidentId });
      expect(await inspect(sent)).toEqual({ result: 'accepted', receivedFiles: [] });
      expect(await row('inspections', sent['id'])).toMatchObject({
        trip_id: trip,
        vehicle_id: vehicle,
        driver_id: driverId,
        odometer_km: before + 120,
        general_notes: 'Oficina avisada',
        has_safety_critical_failure: true,
        incident_id: incidentId,
        photo_file_names: [PHOTO],
      });
      expect(await row('vehicles', vehicle)).toMatchObject({ odometer_km: before + 120 });
      expect(await notice(`inspection:${sent['id']}`)).toBeUndefined();
      expect(((await call('driver_inspections', driverUser)) as Json[])[0]).toMatchObject({
        id: sent['id'],
        hasSafetyCriticalFailure: true,
        items: [{ code: 'brakes', result: 'fail', photoFileNames: [PHOTO] }, { code: 'tyres' }],
      });
      expect(await inspect(sent)).toEqual({ result: 'duplicate', receivedFiles: [] });
    });

    it('decide themselves whether a failure is critical, and tell the office about small defects', async () => {
      const sent = inspection({ hasSafetyCriticalFailure: true, odometerKm: 9_000_000, items: [item('mirrors', 'fail', { notes: 'Partido' }), item('tyres', 'pass', { safetyCritical: true })] });
      await inspect(sent);
      expect(await row('inspections', sent['id'])).toMatchObject({ has_safety_critical_failure: false });
      expect((await row('vehicles', vehicle))['odometer_km']).toBeLessThan(9_000_000);
      expect(await notice(`inspection:${sent['id']}`)).toMatchObject({ severity: 'warning', link: ['/trips', trip], params: { count: 1 } });
    });

    it('are refused when they are not one', async () => {
      const code = async (sent: Json) => (await inspect(sent))['code'];
      expect(await code(inspection({ odometerKm: null }))).toBe('odometerInvalid');
      expect(await code(inspection({ odometerKm: -1 }))).toBe('odometerInvalid');
      expect(await code(inspection({ items: [] }))).toBe('inspectionInvalid');
      expect(await code(inspection({ items: null }))).toBe('inspectionInvalid');
      expect(await code(inspection({ items: [item('tyres', 'maybe')] }))).toBe('inspectionInvalid');
      expect(await code(inspection({ items: [item('tyres', 'fail', { photoFileNames: ['x.jpg'] })] }))).toBe('inspectionInvalid');
      expect(await code(inspection({ vehicleId: foreignVehicle }))).toBe('inspectionInvalid');
      expect(await code(inspection({ id: null }))).toBe('invalidOperation');
    });
  });

  it('shows each photo to the office once it is stored, and takes only the ones named', async () => {
    const reported = incident();
    const checked = failing();
    await report(reported);
    await inspect(checked);
    for (const [kind, sent] of [
      ['incidents', reported],
      ['inspections', checked],
    ] as const) {
      const id = sent['id'];
      const other = kind === 'incidents' ? 'inspections' : 'incidents';
      await refused(path(kind, id), otherUser);
      await refused(path(kind, id), owner);
      await refused(path(kind, id, 'photo-att-9.jpg'));
      await refused(path(other, id));
      await refused(`${path(kind, id)}/x`);
      await refused(path(kind, id, PHOTO, randomUUID()));
      expect(await confirm(kind, id)).toEqual({ result: 'accepted', receivedFiles: [] });
      await upload(path(kind, id));
      expect(await confirm(kind, id)).toEqual({ result: 'accepted', receivedFiles: [PHOTO] });
      expect(await confirm(kind, id, otherUser)).toEqual({ result: 'rejected', code: 'invalidOperation' });
      expect(await confirm('documents', id)).toEqual({ result: 'rejected', code: 'invalidOperation' });
      const files = (user: string) => db.as(user, (s) => s.query('select name from storage.objects where name like $1', [`%/${id}/%`]));
      expect(await files(dispatcher)).toHaveLength(1);
      expect(await files(driverUser)).toHaveLength(1);
      expect(await files(otherUser)).toEqual([]);
      expect(await files(foreigner)).toEqual([]);
      for (const user of [driverUser, owner]) {
        await db.as(user, (s) => s.query('delete from storage.objects where name = $1', [path(kind, id)]));
      }
      expect(await db.admin('select 1 from storage.objects where name = $1', [path(kind, id)])).toHaveLength(1);
    }
    expect(await report(reported)).toEqual({ result: 'duplicate', receivedFiles: [PHOTO] });
  });

  it('keeps every driver and company apart', async () => {
    const reported = incident();
    const checked = inspection();
    await report(reported);
    await inspect(checked);
    expect(await report(reported, otherUser)).toEqual({ result: 'rejected', code: 'invalidOperation' });
    expect(await inspect(checked, otherUser)).toEqual({ result: 'rejected', code: 'invalidOperation' });
    for (const [table, list, id] of [
      ['incidents', 'driver_incidents', reported['id']],
      ['inspections', 'driver_inspections', checked['id']],
    ]) {
      expect(((await call(list, otherUser)) as Json[]).some((r) => r['id'] === id)).toBe(false);
      const count = (user: string) => db.as(user, (s) => s.value<number>(`select count(*)::int from public.${table} where id = $1`, [id]));
      expect(await count(finance)).toBe(1);
      expect(await count(foreigner)).toBe(0);
      expect(await count(driverUser)).toBe(0);
      expect((await db.denied(null, `select * from public.${table}`)).message).toContain('permission denied');
      expect((await db.denied(null, `select public.${list}()`)).message).toContain('permission denied');
      expect((await db.denied(owner, `select public.${list}()`)).message).toContain('no driver access');
    }
    expect((await db.denied(owner, 'select public.driver_submit_incident($1)', [incident()])).message).toContain('no driver access');
    expect((await db.denied(owner, 'select public.driver_submit_inspection($1)', [inspection()])).message).toContain('no driver access');
    expect((await db.denied(owner, `select public.driver_confirm_report_files('incidents', $1)`, [reported['id']])).message).toContain('no driver access');
  });

  it('keeps what was recorded for later while the company is read-only', async () => {
    const before = incident();
    await report(before);
    await db.admin(`update public.subscriptions set status = 'cancelled' where organization_id = $1`, [org]);
    try {
      expect(await report(incident())).toEqual({ result: 'retryable', code: 'companyReadOnly' });
      expect(await inspect(inspection())).toEqual({ result: 'retryable', code: 'companyReadOnly' });
      await refused(path('incidents', before['id']));
      expect(await db.as(owner, (s) => s.query(`update public.incidents set status = 'resolved' where id = $1 returning id`, [before['id']]))).toEqual([]);
    } finally {
      await db.admin(`update public.subscriptions set status = 'trial' where organization_id = $1`, [org]);
    }
  });
});
