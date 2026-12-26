import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

type Json = Record<string, any>;

describe('documents and notifications of the driver', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let dispatcher: string;
  let finance: string;
  let foreignOrg: string;
  let driverId: string;
  let driverUser: string;
  let otherDriver: string;
  let otherUser: string;
  let offlineDriver: string;
  let model: Json;
  let vehicle: string;
  let spareVehicle: string;
  let trailer: string;
  let spareTrailer: string;
  let sequence = 0;

  const call = (name: string, user: string | null, ...args: unknown[]) =>
    db.as(user, (s) => s.value<any>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(', ')})`, args));
  const inbox = (user = driverUser): Promise<Json[]> => call('driver_inbox', user);
  const types = async (user = driverUser) => (await inbox(user)).map((n) => n['type']);
  const documents = (user = driverUser): Promise<Json[]> => call('driver_documents', user);
  const office = (sql: string, params: unknown[], user = dispatcher) => db.as(user, (s) => s.query(sql, params));
  const addTrip = (extra: Json = {}) =>
    db.as(dispatcher, (s) =>
      s.value<string>('select public.create_trip($1)', [
        {
          ...model,
          organization_id: org,
          reference: `N-${++sequence}`,
          vehicle_id: vehicle,
          driver_id: driverId,
          planned_distance_km: 300,
          revenue_amount: 0,
          revenue_currency: 'MZN',
          planned_departure: '2027-01-20T06:00:00Z',
          planned_arrival: '2027-01-20T16:00:00Z',
          ...extra,
        },
      ]),
    );
  const addDocument = async (entityType: string, entityId: string, extra: Json = {}) => {
    const [{ id }] = await db.admin<Json>(
      `insert into public.documents (organization_id, type, title, entity_type, entity_id, issuer, issue_date, expiry_date, file_name, file_size_kb, notes)
       values ($1, $2, $3, $4, $5, 'INATTER', '2020-01-01', $6, $7, 120, 'só para o escritório') returning id`,
      [org, extra['type'] ?? 'insurance', extra['title'] ?? 'Seguro', entityType, entityId, extra['expiry'] ?? null, extra['file'] ?? null],
    );
    return id as string;
  };
  const move = async (tripId: string, ...statuses: string[]) => {
    for (const status of statuses) await office('select public.change_trip_status($1, $2)', [tripId, status]);
  };
  const step = (tripId: string, action: string, user = driverUser) =>
    call('driver_apply_operation', user, { id: `op-${++sequence}`, tripId, action, occurredAt: new Date().toISOString() });
  const inDays = async (days: number) => (await db.admin<Json>(`select (now() at time zone 'Africa/Maputo')::date + $1::int as day`, [days]))[0]['day'];
  const daily = () => db.admin('select private.generate_driver_notifications($1)', [org]);
  const claim = async (): Promise<Json[]> => (await db.admin<Json>('select public.claim_driver_pushes() as taken'))[0]['taken'];
  const register = (token: string, user = driverUser, language = 'pt') => call('driver_register_device', user, token, 'android', language);
  const devices = () => db.admin<Json>('select token, driver_id, language from private.driver_devices order by token');

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    const foreign = await db.createOrganization('Beta Cargas', 'owner@beta.test');
    foreignOrg = foreign.organizationId;
    await db.as(owner, (s) => s.query('select public.seed_demo_data()'));
    dispatcher = await db.addMember(org, 'dispatcher', 'dispatch@alfa.test');
    finance = await db.addMember(org, 'finance', 'finance@alfa.test');
    const drivers = await db.admin<{ id: string }>(`select id from public.drivers where organization_id = $1 and status = 'active' limit 3`, [org]);
    [driverId, otherDriver, offlineDriver] = drivers.map((d) => d.id);
    driverUser = await db.createUser('258840000001@drivers.test');
    otherUser = await db.createUser('258840000002@drivers.test');
    await db.admin('update public.drivers set user_id = $2 where id = $1', [driverId, driverUser]);
    await db.admin('update public.drivers set user_id = $2 where id = $1', [otherDriver, otherUser]);
    [model] = await db.admin<Json>('select customer_id, origin, destination, cargo from public.trips where organization_id = $1 limit 1', [org]);
    [vehicle, spareVehicle] = (await db.admin<Json>('select id from public.vehicles where organization_id = $1 limit 2', [org])).map((v) => v['id']);
    [trailer, spareTrailer] = (await db.admin<Json>('select id from public.trailers where organization_id = $1 limit 2', [org])).map((t) => t['id']);
  });

  afterAll(() => db.close());

  beforeEach(async () => {
    await db.admin('delete from public.trips where driver_id = any ($1)', [[driverId, otherDriver]]);
    await db.admin('delete from public.documents');
    await db.admin('delete from private.driver_notifications');
    await db.admin('delete from private.driver_devices');
    await db.admin('update public.drivers set assigned_vehicle_id = null');
    await db.admin('update public.vehicles set linked_trailer_id = null');
  });

  describe('documents', () => {
    it('shows those of the driver, the trucks and trailers they use and their trips', async () => {
      const trip = await addTrip({ trailer_id: trailer });
      const mine = await addDocument('driver', driverId, { type: 'driver_licence', title: 'Carta de condução', expiry: '2027-05-01', file: 'carta.pdf' });
      const truck = await addDocument('vehicle', vehicle);
      const semi = await addDocument('trailer', trailer);
      const waybill = await addDocument('trip', trip, { type: 'waybill', title: 'Guia' });
      // Not theirs, or not a driver's business.
      await addDocument('driver', otherDriver);
      await addDocument('vehicle', spareVehicle);
      await addDocument('trailer', spareTrailer);
      await addDocument('trip', await addTrip({ driver_id: otherDriver, vehicle_id: spareVehicle }));
      await addDocument('customer', model['customer_id']);
      await addDocument('driver', driverId, { type: 'contract', title: 'Contrato de trabalho' });

      const seen = await documents();
      expect(seen.map((d) => d['id']).sort()).toEqual([mine, truck, semi, waybill].sort());
      expect(seen[0]).toMatchObject({
        id: mine,
        type: 'driver_licence',
        title: 'Carta de condução',
        entityType: 'driver',
        entityId: driverId,
        entityLabel: null,
        issuer: 'INATTER',
        expiryDate: '2027-05-01',
        // Named in the record, but never stored.
        fileName: null,
        fileSizeKb: 120,
      });
      expect(JSON.stringify(seen)).not.toContain('escritório');
      const [{ plate_number: plate }] = await db.admin<Json>('select plate_number from public.vehicles where id = $1', [vehicle]);
      expect(seen.find((d) => d['id'] === truck)).toMatchObject({ entityLabel: plate });
    });

    it('follows the assigned truck and its trailer, and lets go of a truck after the trip', async () => {
      const trip = await addTrip();
      await addDocument('vehicle', vehicle);
      const waybill = await addDocument('trip', trip);
      expect(await documents()).toHaveLength(2);
      await move(trip, 'preparing', 'in_transit', 'delivered', 'completed');
      expect((await documents()).map((d) => d['id'])).toEqual([waybill]);

      await db.admin('update public.vehicles set linked_trailer_id = $2 where id = $1', [vehicle, trailer]);
      await db.admin('update public.drivers set assigned_vehicle_id = $2 where id = $1', [driverId, vehicle]);
      await addDocument('trailer', trailer);
      expect(await documents()).toHaveLength(3);
    });

    it('opens the files of exactly those documents', async () => {
      const mine = await addDocument('driver', driverId, { file: 'Carta de condução.pdf' });
      const other = await addDocument('driver', otherDriver, { file: 'carta.pdf' });
      const contract = await addDocument('driver', driverId, { type: 'contract', file: 'contrato.pdf' });
      const path = (id: string, file: string, organization = org) => `${organization}/documents/${id}/${file}`;
      const names = [path(mine, 'Carta_de_conducao.pdf'), path(mine, '.emptyFolderPlaceholder'), path(other, 'carta.pdf'), path(contract, 'contrato.pdf'), path(mine, 'Carta_de_conducao.pdf', foreignOrg)];
      for (const name of names) await db.admin(`insert into storage.objects (bucket_id, name) values ('files', $1)`, [name]);

      const visible = (user: string) => db.as(user, (s) => s.query<Json>(`select name from storage.objects where name like '%/documents/%'`));
      expect((await documents())[0]).toMatchObject({ id: mine, fileName: 'Carta_de_conducao.pdf' });
      expect((await visible(driverUser)).map((o) => o['name'])).toEqual([names[0]]);
      const insert = `insert into storage.objects (bucket_id, name) values ('files', $1)`;
      expect((await db.denied(driverUser, insert, [path(mine, 'nova.pdf')])).message).toContain('row-level security');
      await db.as(driverUser, (s) => s.query(`delete from storage.objects where name = $1`, [names[0]]));
      expect(await visible(driverUser)).toHaveLength(1);
    });
  });

  describe('trips', () => {
    it('tells of a new trip, its changes and its end, each once', async () => {
      const trip = await addTrip();
      expect(await inbox()).toEqual([
        expect.objectContaining({
          type: 'tripAssigned',
          priority: 'high',
          entityType: 'trip',
          entityId: trip,
          readAt: null,
          params: { reference: `N-${sequence}`, origin: model['origin'].city, destination: model['destination'].city },
        }),
      ]);

      for (const hour of ['07', '08']) await office(`update public.trips set planned_departure = $2 where id = $1`, [trip, `2027-01-20T${hour}:00:00Z`]);
      await office('update public.trips set vehicle_id = $2 where id = $1', [trip, spareVehicle]);
      expect((await types()).sort()).toEqual(['tripAssigned', 'tripScheduleChanged', 'tripUpdated']);
      // Money and the office's preparations are not news for the driver.
      await db.admin('delete from private.driver_notifications');
      await db.admin('update public.trips set revenue_amount = 5000 where id = $1', [trip]);
      await office(`select public.change_trip_status($1, 'preparing')`, [trip]);
      expect(await types()).toEqual([]);

      await office(`update public.trips set notes = 'Portão 2' where id = $1`, [trip]);
      await office(`select public.change_trip_status($1, 'cancelled')`, [trip]);
      expect(await types()).toEqual(['tripCancelled']);
      await office(`select public.change_trip_status($1, 'planned')`, [trip]);
      expect((await types())[0]).toBe('tripAssigned');
    });

    it('tells both drivers when a trip changes hands', async () => {
      const trip = await addTrip();
      await office('update public.trips set driver_id = $2 where id = $1', [trip, otherDriver]);
      expect(await types()).toEqual(['tripRemoved']);
      expect(await types(otherUser)).toEqual(['tripAssigned']);
    });

    it('says nothing of what the driver did, of a refused trip, or to a driver without the app', async () => {
      const trip = await addTrip();
      await db.admin('delete from private.driver_notifications');
      for (const action of ['accept', 'ready', 'depart', 'arrive']) expect(await step(trip, action)).toEqual({ result: 'accepted' });
      expect(await types()).toEqual([]);

      const refused = await addTrip();
      await db.admin('delete from private.driver_notifications');
      await call('driver_apply_operation', driverUser, { id: `op-${++sequence}`, tripId: refused, action: 'decline', occurredAt: new Date().toISOString(), note: 'Doente' });
      await office('update public.trips set driver_id = $2 where id = $1', [refused, offlineDriver]);
      expect(await db.admin('select 1 from private.driver_notifications')).toHaveLength(0);
      await office(`update public.trips set notes = 'x' where id = $1`, [refused]);
      expect(await db.admin('select 1 from private.driver_notifications')).toHaveLength(0);
    });

    it('asks for the proof of a delivery the office confirmed, until it arrives', async () => {
      const onPaper = await addTrip();
      await move(onPaper, 'preparing', 'in_transit', 'delivered');
      expect(await types()).not.toContain('deliveryEvidenceRequired');

      const trip = await addTrip();
      for (const action of ['accept', 'ready', 'depart', 'arrive']) await step(trip, action);
      await office(`select public.change_trip_status($1, 'delivered')`, [trip]);
      const asked = async () => (await inbox()).find((n) => n['type'] === 'deliveryEvidenceRequired');
      expect(await asked()).toMatchObject({ entityId: trip, readAt: null });
      await call('driver_submit_delivery', driverUser, { id: randomUUID(), tripId: trip, outcome: 'full', receiverName: 'Sr. Moyo', deliveredAt: new Date().toISOString() });
      expect((await asked())?.['readAt']).not.toBeNull();
    });
  });

  it('tells of the decision on an expense the driver sent, and only of those', async () => {
    const add = async (submittedBy: string | null) => {
      const [{ id }] = await db.admin<Json>(
        `insert into public.expenses (organization_id, date, category, amount_amount, amount_currency, vendor, driver_id, submitted_by_driver_id)
         values ($1, '2026-12-01', 'tolls', 500, 'MZN', 'TRAC Portagem', $2, $3) returning id`,
        [org, driverId, submittedBy],
      );
      return id as string;
    };
    const decide = (id: string, status: string) => office('update public.expenses set approval_status = $2 where id = $1', [id, status], finance);
    await decide(await add(null), 'approved');
    expect(await types()).toEqual([]);

    const sent = await add(driverId);
    await decide(sent, 'approved');
    expect(await inbox()).toEqual([expect.objectContaining({ type: 'expenseApproved', entityType: 'expense', entityId: sent, params: expect.objectContaining({ supplier: 'TRAC Portagem' }) })]);
    await decide(sent, 'rejected');
    expect(await types()).toEqual(['expenseRejected']);
    await decide(sent, 'pending');
    expect(await types()).toEqual([]);
  });

  it('tells of an answer to an incident', async () => {
    const id = randomUUID();
    await call('driver_submit_incident', driverUser, {
      id, tripId: null, vehicleId: vehicle, type: 'breakdown', severity: 'high', description: 'Fuga de ar', immediateAction: '', location: '',
      occurredAt: new Date().toISOString(), stopsTrip: true, photoFileNames: [],
    });
    expect(await types()).toEqual([]);
    await office(`update public.incidents set status = 'acknowledged', response = 'Mecânico a caminho' where id = $1`, [id]);
    expect(await inbox()).toEqual([expect.objectContaining({ type: 'incidentFollowUp', priority: 'high', entityId: id })]);
    await office(`update public.incidents set status = 'open', response = '' where id = $1`, [id]);
    expect(await types()).toEqual(['incidentFollowUp']);
  });

  it('warns of documents about to expire once, and again when they have', async () => {
    await db.admin('update public.drivers set assigned_vehicle_id = $2 where id = $1', [driverId, vehicle]);
    const insurance = await addDocument('vehicle', vehicle, { expiry: await inDays(10) });
    await addDocument('driver', driverId, { type: 'medical_certificate', title: 'Atestado', expiry: await inDays(-3) });
    await addDocument('driver', driverId, { type: 'driver_licence', expiry: await inDays(90) });
    await daily();
    await daily();
    expect((await inbox()).map((n) => [n['type'], n['params'].document]).sort()).toEqual([
      ['documentExpired', 'Atestado'],
      ['documentExpiring', 'Seguro'],
    ]);
    // Renewed: the warning goes, and does not come back.
    await db.admin('update public.documents set expiry_date = $2 where id = $1', [insurance, await inDays(365)]);
    await daily();
    expect(await types()).toEqual(['documentExpired']);
  });

  it('keeps notifications to their driver', async () => {
    await addTrip();
    const [{ id }] = await inbox();
    expect(await inbox(otherUser)).toEqual([]);
    await call('driver_mark_notifications_read', otherUser, [id]);
    expect((await inbox())[0]['readAt']).toBeNull();
    await call('driver_mark_notifications_read', driverUser, [id]);
    expect((await inbox())[0]['readAt']).not.toBeNull();

    for (const user of [driverUser, owner]) {
      for (const table of ['driver_notifications', 'driver_devices']) {
        expect((await db.denied(user, `select * from private.${table}`)).message).toMatch(/permission denied/);
      }
      expect((await db.denied(user, 'select public.claim_driver_pushes()')).message).toMatch(/permission denied/);
      expect((await db.denied(user, `select public.settle_driver_pushes('{}', '{}')`)).message).toMatch(/permission denied/);
    }
    for (const name of ['driver_documents', 'driver_inbox']) {
      expect((await db.denied(owner, `select public.${name}()`)).message).toContain('no driver access');
      expect((await db.denied(null, `select public.${name}()`)).message).toMatch(/permission denied/);
    }
  });

  describe('push messages', () => {
    it('go once to the phones the driver had at the time', async () => {
      await addTrip();
      await register('early');
      expect(await claim()).toEqual([]);

      const trip = await addTrip();
      const taken = await claim();
      expect(taken).toEqual([
        expect.objectContaining({ type: 'tripAssigned', priority: 'high', entityType: 'trip', entityId: trip, devices: [{ token: 'early', language: 'pt' }] }),
      ]);
      expect(await claim()).toEqual([]);
      await db.admin('select public.settle_driver_pushes($1, $2)', [[taken[0]['id']], []]);
      await db.admin(`update private.driver_notifications set push_claimed_at = now() - interval '10 minutes'`);
      expect(await claim()).toEqual([]);
    });

    it('are tried again, but not for ever nor when read', async () => {
      await register('phone');
      await addTrip();
      const later = () => db.admin(`update private.driver_notifications set push_claimed_at = now() - interval '3 minutes'`);
      for (let attempt = 1; attempt <= 5; attempt++) {
        expect(await claim(), `attempt ${attempt}`).toHaveLength(1);
        await later();
      }
      expect(await claim()).toEqual([]);

      await addTrip();
      await call('driver_mark_notifications_read', driverUser, (await inbox()).map((n) => n['id']));
      expect(await claim()).toEqual([]);
    });

    it('never reach a phone that changed hands or a driver without access', async () => {
      await register('shared');
      await register('shared', otherUser, 'en');
      expect(await devices()).toEqual([{ token: 'shared', driver_id: otherDriver, language: 'en' }]);
      await addTrip();
      expect(await claim()).toEqual([]);

      await register('mine');
      await addTrip();
      await db.admin(`update public.drivers set user_id = null where id = $1`, [driverId]);
      expect(await claim()).toEqual([]);
      await db.admin(`update public.drivers set user_id = $2 where id = $1`, [driverId, driverUser]);
      expect(await claim()).toHaveLength(1);
    });

    it('stop when the driver signs out, and forget phones without the app', async () => {
      await register('one');
      await call('driver_unregister_device', otherUser, 'one');
      expect(await devices()).toHaveLength(1);
      await call('driver_unregister_device', driverUser, 'one');
      expect(await devices()).toEqual([]);

      for (let i = 1; i <= 7; i++) await register(`t${i}`);
      expect((await devices()).map((d) => d['token'])).toEqual(['t3', 't4', 't5', 't6', 't7']);
      await db.admin('select public.settle_driver_pushes($1, $2)', [[], ['t3', 't4']]);
      expect(await devices()).toHaveLength(3);
    });

    it('ask the edge function once per transaction, when it is set up', async () => {
      const requests = () => db.admin<Json>('select * from net.requests');
      await register('phone');
      await addTrip();
      // What Supabase provides: the Vault and pg_net.
      await db.admin(`create schema vault`);
      await db.admin(`create table vault.decrypted_secrets (name text, decrypted_secret text)`);
      await db.admin(`create schema net`);
      await db.admin(`create table net.requests (url text, headers jsonb)`);
      await db.admin(`create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
        returns bigint language sql as $$ insert into net.requests values (url, headers) returning 1::bigint $$`);
      await db.admin(`insert into pg_catalog.pg_extension (oid, extname, extowner, extnamespace, extrelocatable, extversion) values (99999, 'pg_net', 10, 'net'::regnamespace, false, '0')`);
      await addTrip();
      expect(await requests()).toHaveLength(0);

      await db.admin(`insert into vault.decrypted_secrets values ('driver_push_url', 'https://example.test/push'), ('driver_push_secret', 's3cret')`);
      const trip = await addTrip();
      expect(await requests()).toEqual([{ url: 'https://example.test/push', headers: { 'Content-Type': 'application/json', 'x-push-secret': 's3cret' } }]);
      await office(`update public.trips set notes = 'a', planned_arrival = '2027-01-21T16:00:00Z' where id = $1`, [trip]);
      expect(await requests()).toHaveLength(2);

      // A failing call does not stop the office.
      await db.admin('drop table net.requests');
      await office(`update public.trips set notes = 'b' where id = $1`, [trip]);
      expect((await db.admin<Json>('select notes from public.trips where id = $1', [trip]))[0]['notes']).toBe('b');
    });
  });
});
