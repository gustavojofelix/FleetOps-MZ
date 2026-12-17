import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

type Json = Record<string, any>;

describe('expenses and fuel recorded by the driver', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let finance: string;
  let manager: string;
  let driverId: string;
  let driverUser: string;
  let otherUser: string;
  let trip: Json;
  let foreignTrip: string;

  const toll = (extra: Json = {}): Json => ({
    operationId: `op-${randomUUID()}`,
    id: randomUUID(),
    category: 'tolls',
    amount: 250.5,
    currency: 'MZN',
    paidAt: new Date(Date.now() - 3_600_000).toISOString(),
    supplier: 'TRAC',
    description: 'Portagem da Moamba',
    ...extra,
  });
  const fuel = (extra: Json = {}): Json =>
    toll({
      category: 'fuel',
      amount: 25_875,
      litres: 300,
      pricePerLitre: 86.25,
      odometerKm: 1,
      supplier: 'Petromoc',
      station: 'Petromoc Dondo',
      tripId: trip['id'],
      ...extra,
    });
  const submit = (expense: Json, user = driverUser) => db.as(user, (s) => s.value<Json>('select public.driver_submit_expense($1)', [expense]));
  const mine = (user = driverUser) => db.as(user, (s) => s.value<Json[]>('select public.driver_expenses()'));
  const listed = async (id: string) => (await mine()).find((expense) => expense['id'] === id);
  const expense = async (id: string) => (await db.admin<Json>('select * from public.expenses where id = $1', [id]))[0];
  const fuelRecord = async (id: string) => (await db.admin<Json>('select * from public.fuel_records where id = $1', [id]))[0];
  const decide = (id: string, status: string, reason = '') =>
    db.as(finance, (s) => s.query('update public.expenses set approval_status = $2, rejection_reason = $3 where id = $1', [id, status, reason]));
  const path = (kind: string, id: string, file = 'receipt-a1.jpg', organization = org) => `${organization}/${kind}/${id}/${file}`;
  const INSERT_FILE = `insert into storage.objects (bucket_id, name) values ('files', $1)`;
  const upload = (name: string, user = driverUser) => db.as(user, (s) => s.query(INSERT_FILE, [name]));
  const confirm = (id: string, file = 'receipt-a1.jpg', user = driverUser) =>
    db.as(user, (s) => s.value<Json>('select public.driver_confirm_receipt($1, $2)', [id, file]));

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    await db.as(owner, (s) => s.query('select public.seed_demo_data()'));
    finance = await db.addMember(org, 'finance', 'finance@alfa.test');
    manager = await db.addMember(org, 'fleet_manager', 'fleet@alfa.test');
    const drivers = await db.admin<{ id: string }>(
      `select d.id from public.drivers d where d.organization_id = $1 and d.status <> 'inactive'
         and exists (select 1 from public.trips t where t.driver_id = d.id) order by d.id limit 2`,
      [org],
    );
    driverId = drivers[0].id;
    driverUser = await db.createUser('258840000001@drivers.test');
    otherUser = await db.createUser('258840000002@drivers.test');
    await db.admin('update public.drivers set user_id = $2 where id = $1', [driverId, driverUser]);
    await db.admin('update public.drivers set user_id = $2 where id = $1', [drivers[1].id, otherUser]);
    [trip] = await db.admin<Json>('select id, vehicle_id from public.trips where driver_id = $1 limit 1', [driverId]);
    foreignTrip = (await db.admin<{ id: string }>('select id from public.trips where driver_id = $1 limit 1', [drivers[1].id]))[0].id;
  });

  afterAll(() => db.close());

  it('records an expense that waits for approval, in the name of the driver', async () => {
    const sent = toll({ category: 'allowance', tripId: trip['id'], odometerKm: 120_300 });
    expect(await submit(sent)).toEqual({ result: 'accepted', receiptFileName: null });

    expect(await expense(sent['id'])).toMatchObject({
      organization_id: org,
      category: 'driver_allowance',
      amount_amount: '250.50',
      amount_currency: 'MZN',
      trip_id: trip['id'],
      vehicle_id: trip['vehicle_id'],
      driver_id: driverId,
      submitted_by_driver_id: driverId,
      submitted_by_user_id: null,
      approval_status: 'pending',
      vendor: 'TRAC',
    });
    expect((await expense(sent['id']))['reference']).toMatch(/^DSP-/);
    expect(await listed(sent['id'])).toMatchObject({ category: 'allowance', amount: 250.5, status: 'pending', odometerKm: 120_300, tripId: trip['id'] });
    expect(new Date((await listed(sent['id']))!['paidAt']).toISOString()).toBe(sent['paidAt']);

    const [entry] = await db.admin<Json>(`select * from public.audit_log where record_id = $1 and action = 'insert'`, [sent['id']]);
    expect(entry['changed_by_name']).not.toBe('');
  });

  it('keeps the day of the company, not of the server', async () => {
    // 23:30 UTC is already the next day in Maputo.
    const day = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    const sent = toll({ paidAt: `${day}T23:30:00Z` });
    await submit(sent);
    const [row] = await db.admin<{ next: boolean }>('select date = $2::date + 1 as next from public.expenses where id = $1', [sent['id'], day]);
    expect(row.next).toBe(true);
  });

  it('recognises a submission sent twice', async () => {
    const sent = toll();
    await submit(sent);
    expect(await submit(sent)).toEqual({ result: 'duplicate', receiptFileName: null });
    expect((await mine()).filter((e) => e['id'] === sent['id'])).toHaveLength(1);

    const fill = fuel();
    await submit(fill);
    expect(await submit(fill)).toMatchObject({ result: 'duplicate' });
  });

  it('records fuel as the office would, and moves the odometer of the truck forward', async () => {
    const odometer = async () => (await db.admin<{ odometer_km: number }>('select odometer_km from public.vehicles where id = $1', [trip['vehicle_id']]))[0].odometer_km;
    const before = await odometer();
    const sent = fuel({ odometerKm: before + 420, fullTank: false });
    expect(await submit(sent)).toMatchObject({ result: 'accepted' });
    expect(await fuelRecord(sent['id'])).toMatchObject({
      driver_id: driverId,
      vehicle_id: trip['vehicle_id'],
      litres: '300.00',
      price_per_litre_amount: '86.250',
      total_amount_amount: '25875.00',
      full_tank: false,
      station: 'Petromoc',
      location: 'Petromoc Dondo',
    });
    expect((await fuelRecord(sent['id']))['reference']).toMatch(/^ABS-/);
    expect(await odometer()).toBe(before + 420);
    expect(await listed(sent['id'])).toMatchObject({
      category: 'fuel',
      status: 'recorded',
      litres: 300,
      pricePerLitre: 86.25,
      fullTank: false,
      station: 'Petromoc Dondo',
    });

    // An older reading, or one digit too many, stays on the record only.
    await submit(fuel({ odometerKm: before }));
    const typo = fuel({ odometerKm: 9_000_000 });
    await submit(typo);
    expect((await fuelRecord(typo['id']))['odometer_km']).toBe(9_000_000);
    expect(await odometer()).toBe(before + 420);
  });

  it('tells the driver why an expense was rejected and takes the correction', async () => {
    const sent = toll();
    await submit(sent);
    expect((await db.denied(manager, `update public.expenses set approval_status = 'rejected' where id = $1`, [sent['id']])).message).toContain('only owner');
    await decide(sent['id'], 'rejected', 'O recibo não se lê');
    expect(await listed(sent['id'])).toMatchObject({ status: 'rejected', rejectionReason: 'O recibo não se lê' });
    expect((await listed(sent['id']))!['reviewedAt']).toBeTruthy();

    // A late copy of the first submission does not count as a correction.
    expect(await submit(sent)).toMatchObject({ result: 'duplicate' });
    expect((await expense(sent['id']))['approval_status']).toBe('rejected');

    expect(await submit({ ...sent, operationId: 'op-2', amount: 205 })).toMatchObject({ result: 'accepted' });
    expect(await expense(sent['id'])).toMatchObject({ approval_status: 'pending', rejection_reason: '', amount_amount: '205.00', approved_by: null });
    expect(await submit({ ...fuel(), id: sent['id'] })).toEqual({ result: 'rejected', code: 'categoryLocked' });
  });

  it('does not change what the office approved, recorded or deleted', async () => {
    const sent = toll();
    await submit(sent);
    await decide(sent['id'], 'approved');
    expect(await submit({ ...sent, operationId: 'op-late', amount: 9_999 })).toEqual({ result: 'conflict', code: 'expenseClosed' });
    expect((await expense(sent['id']))['amount_amount']).toBe('250.50');

    const fill = fuel();
    await submit(fill);
    expect(await submit({ ...fill, operationId: 'op-late' })).toEqual({ result: 'conflict', code: 'expenseClosed' });

    const removed = toll();
    await submit(removed);
    await db.as(owner, (s) => s.query('delete from public.expenses where id = $1', [removed['id']]));
    expect(await submit(removed)).toEqual({ result: 'conflict', code: 'expenseRemoved' });
    expect(await expense(removed['id'])).toBeUndefined();
    expect(await listed(removed['id'])).toBeUndefined();
  });

  it('refuses what cannot be right, for the driver to correct', async () => {
    const code = async (sent: Json) => (await submit(sent))['code'];
    expect(await code(toll({ amount: 0 }))).toBe('amountInvalid');
    expect(await code(toll({ amount: 'NaN' }))).toBe('amountInvalid');
    expect(await code(toll({ currency: 'EUR' }))).toBe('amountInvalid');
    expect(await code(toll({ category: 'insurance' }))).toBe('categoryInvalid');
    expect(await code(toll({ paidAt: '2031-01-01T00:00:00Z' }))).toBe('dateInvalid');
    expect(await code(toll({ paidAt: null }))).toBe('dateInvalid');
    expect(await code(toll({ tripId: foreignTrip }))).toBe('expenseTripNotYours');
    expect(await code(toll({ tripId: randomUUID() }))).toBe('expenseTripNotYours');
    expect(await code(fuel({ odometerKm: null }))).toBe('odometerInvalid');
    expect(await code(fuel({ litres: 0 }))).toBe('fuelInvalid');
    expect((await db.denied(driverUser, 'select public.driver_submit_expense($1)', [toll({ id: 'not-an-id' })])).message).toContain('uuid');
  });

  it('asks for a truck when fuel has neither trip nor assigned vehicle', async () => {
    const [{ assigned }] = await db.admin<{ assigned: string | null }>('select assigned_vehicle_id as assigned from public.drivers where id = $1', [driverId]);
    const foreignVehicle = (
      await db.admin<{ id: string }>(
        'select v.id from public.vehicles v where not exists (select 1 from public.trips t where t.vehicle_id = v.id and t.driver_id = $1) limit 1',
        [driverId],
      )
    )[0].id;
    await db.admin('update public.drivers set assigned_vehicle_id = null where id = $1', [driverId]);
    expect(await submit(fuel({ tripId: null, vehicleId: foreignVehicle }))).toEqual({ result: 'rejected', code: 'fuelNeedsVehicle' });
    expect(await submit(fuel({ tripId: null, vehicleId: trip['vehicle_id'] }))).toMatchObject({ result: 'accepted' });
    expect(await submit(toll({ vehicleId: '' }))).toMatchObject({ result: 'accepted' });
    await db.admin('update public.drivers set assigned_vehicle_id = $2 where id = $1', [driverId, assigned]);
  });

  it('keeps every driver and company apart', async () => {
    const sent = toll();
    await submit(sent);
    expect((await mine(otherUser)).some((e) => e['id'] === sent['id'])).toBe(false);
    expect(await submit({ ...sent, operationId: 'op-other' }, otherUser)).toEqual({ result: 'rejected', code: 'invalidOperation' });
    // An id that belongs to a cost of the office.
    const [own] = await db.admin<{ id: string }>('select id from public.expenses where submitted_by_driver_id is null limit 1');
    expect((await db.denied(driverUser, 'select public.driver_submit_expense($1)', [toll({ id: own.id })])).message).toContain('duplicate key');
    // Nothing by the tables themselves, and nothing for people who are not drivers.
    expect(await db.as(driverUser, (s) => s.query('select * from public.expenses'))).toEqual([]);
    expect((await db.denied(owner, 'select public.driver_expenses()')).message).toContain('no driver access');
    expect((await db.denied(owner, 'select public.driver_submit_expense($1)', [toll()])).message).toContain('no driver access');
    expect((await db.denied(null, 'select public.driver_expenses()')).message).toContain('permission denied');
  });

  describe('receipts', () => {
    it('shows a receipt once its file arrived', async () => {
      const sent = toll();
      await submit(sent);
      expect(await confirm(sent['id'])).toEqual({ result: 'retryable', code: 'receiptMissing' });
      await upload(path('expenses', sent['id']));
      expect((await expense(sent['id']))['receipt_file_name']).toBeNull();
      expect(await confirm(sent['id'])).toEqual({ result: 'accepted' });
      expect(await confirm(sent['id'])).toEqual({ result: 'accepted' });
      expect((await listed(sent['id']))!['receiptFileName']).toBe('receipt-a1.jpg');
      // The office reads it through its own policy.
      expect(await db.as(finance, (s) => s.query('select name from storage.objects where name = $1', [path('expenses', sent['id'])]))).toHaveLength(1);
    });

    it('takes files only into the folders of the driver’s own open costs', async () => {
      const sent = toll();
      await submit(sent);
      const refused = async (name: string, user = driverUser) => expect((await db.denied(user, INSERT_FILE, [name])).message).toContain('row-level security');
      await refused(path('expenses', sent['id']), otherUser);
      await refused(path('fuel', sent['id']));
      await refused(path('documents', sent['id']));
      await refused(path('expenses', sent['id'], 'logo.png'));
      await refused(path('expenses', sent['id'], 'receipt-a/b.jpg'));
      await refused(path('expenses', randomUUID()));
      await refused(path('expenses', sent['id'], 'receipt-a1.jpg', randomUUID()));

      await upload(path('expenses', sent['id']));
      expect(await db.as(driverUser, (s) => s.query('select name from storage.objects'))).toEqual(expect.arrayContaining([{ name: path('expenses', sent['id']) }]));
      expect(await db.as(otherUser, (s) => s.query('select name from storage.objects'))).toEqual([]);
      // What was handed in stays as it was.
      await db.as(driverUser, (s) => s.query('delete from storage.objects where name = $1', [path('expenses', sent['id'])]));
      expect(await db.admin('select 1 from storage.objects where name = $1', [path('expenses', sent['id'])])).toHaveLength(1);

      await confirm(sent['id']);
      await decide(sent['id'], 'approved');
      await refused(path('expenses', sent['id'], 'receipt-a2.jpg'));
    });

    it('still takes the photo when the office approved before it arrived', async () => {
      const sent = toll();
      await submit(sent);
      await decide(sent['id'], 'approved');
      await upload(path('expenses', sent['id']));
      expect(await confirm(sent['id'])).toEqual({ result: 'accepted' });
      expect(await expense(sent['id'])).toMatchObject({ receipt_file_name: 'receipt-a1.jpg', approval_status: 'approved' });

      const fill = fuel();
      await submit(fill);
      await upload(path('fuel', fill['id']));
      await confirm(fill['id']);
      expect((await fuelRecord(fill['id']))['receipt_file_name']).toBe('receipt-a1.jpg');
    });

    it('keeps or replaces the receipt with a correction', async () => {
      const sent = toll();
      await submit(sent);
      await upload(path('expenses', sent['id']));
      await confirm(sent['id']);
      await decide(sent['id'], 'rejected', 'Valor errado');
      expect(await submit({ ...sent, operationId: 'op-keep', receiptFileName: 'receipt-a1.jpg' })).toEqual({ result: 'accepted', receiptFileName: 'receipt-a1.jpg' });
      await decide(sent['id'], 'rejected', 'Recibo errado');
      expect(await submit({ ...sent, operationId: 'op-new', receiptFileName: 'receipt-b2.jpg' })).toEqual({ result: 'accepted', receiptFileName: null });
      await upload(path('expenses', sent['id'], 'receipt-b2.jpg'));
      await confirm(sent['id'], 'receipt-b2.jpg');
      expect((await expense(sent['id']))['receipt_file_name']).toBe('receipt-b2.jpg');
    });
  });

  it('keeps what was recorded for later while the company is read-only', async () => {
    const sent = toll();
    await submit(sent);
    await db.admin(`update public.subscriptions set status = 'cancelled' where organization_id = $1`, [org]);
    try {
      expect(await submit(toll())).toEqual({ result: 'retryable', code: 'companyReadOnly' });
      expect((await db.denied(driverUser, INSERT_FILE, [path('expenses', sent['id'])])).message).toContain('row-level security');
      expect((await mine()).length).toBeGreaterThan(0);
    } finally {
      await db.admin(`update public.subscriptions set status = 'trial' where organization_id = $1`, [org]);
    }
  });

  it('answers nothing to a driver whose access was taken away', async () => {
    await db.admin(`update public.drivers set status = 'inactive' where user_id = $1`, [otherUser]);
    expect((await db.denied(otherUser, 'select public.driver_expenses()')).message).toContain('no driver access');
    expect((await db.denied(otherUser, 'select public.driver_confirm_receipt($1, $2)', [randomUUID(), 'x'])).message).toContain('no driver access');
  });
});
