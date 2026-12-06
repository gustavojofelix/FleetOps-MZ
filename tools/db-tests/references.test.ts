import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

describe('reference numbers', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let vehicle: string;
  let year: string;

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    [{ id: vehicle }] = await db.admin<{ id: string }>(
      `insert into public.vehicles (organization_id, plate_number, type) values ($1, 'AAA-001-MC', 'truck_tractor') returning id`,
      [org],
    );
    [{ year }] = await db.admin<{ year: string }>(`select to_char(now() at time zone 'Africa/Maputo', 'YYYY') as year`);
  });

  afterAll(() => db.close());

  const addFuel = (reference = '') =>
    db.as(owner, (s) =>
      s.value<string>(
        `insert into public.fuel_records
           (organization_id, reference, "timestamp", vehicle_id, odometer_km, litres,
            price_per_litre_amount, price_per_litre_currency, total_amount_amount, total_amount_currency)
         values ($1, $2, now(), $3, 1000, 50, 90, 'MZN', 4500, 'MZN') returning reference`,
        [org, reference, vehicle],
      ),
    );

  it('numbers a series from 1 and keeps counting', async () => {
    expect(await addFuel()).toBe('ABS-00001');
    expect(await addFuel()).toBe('ABS-00002');
  });

  it('keeps a reference typed by the user and never reuses it', async () => {
    expect(await addFuel('ABS-00003')).toBe('ABS-00003');
    expect(await addFuel('TALAO-77')).toBe('TALAO-77');
    expect(await addFuel()).toBe('ABS-00004');
  });

  it('continues after the highest reference already stored', async () => {
    await db.admin(
      `insert into public.expenses (organization_id, reference, date, category, amount_amount, amount_currency)
       values ($1, 'DSP-01250', current_date, 'tolls', 100, 'MZN')`,
      [org],
    );
    const reference = await db.as(owner, (s) =>
      s.value<string>(
        `insert into public.expenses (organization_id, date, category, amount_amount, amount_currency)
         values ($1, current_date, 'tolls', 50, 'MZN') returning reference`,
        [org],
      ),
    );
    expect(reference).toBe('DSP-01251');
  });

  it('numbers work orders per year', async () => {
    await db.admin(
      `insert into public.maintenance_records (organization_id, work_order_number, vehicle_id, type, planned_date)
       values ($1, 'OT-2020-0412', $2, 'preventive', '2020-05-01')`,
      [org, vehicle],
    );
    const number = await db.as(owner, (s) =>
      s.value<string>(
        `insert into public.maintenance_records (organization_id, vehicle_id, type, planned_date)
         values ($1, $2, 'preventive', current_date) returning work_order_number`,
        [org, vehicle],
      ),
    );
    expect(number).toBe(`OT-${year}-0001`);
  });

  it('numbers documents', async () => {
    const reference = await db.as(owner, (s) =>
      s.value<string>(
        `insert into public.documents (organization_id, type, title, entity_type, entity_id, issue_date)
         values ($1, 'insurance', 'Seguro', 'vehicle', $2, current_date) returning reference`,
        [org, vehicle],
      ),
    );
    expect(reference).toBe('DOC-00001');
  });

  it('numbers trips created through create_trip, continuing the demo data', async () => {
    const other = await db.createOrganization('Beta Cargas', 'owner@beta.test');
    await db.as(other.ownerId, (s) => s.query('select public.seed_demo_data()'));
    const [{ max }] = await db.admin<{ max: number }>(
      `select coalesce(max(substring(reference from '^VG-${year}-(\\d+)$')::int), 0) as max from public.trips where organization_id = $1`,
      [other.organizationId],
    );
    const [template] = await db.admin(
      `select customer_id, vehicle_id, driver_id, origin, destination, cargo, planned_distance_km
         from public.trips where organization_id = $1 limit 1`,
      [other.organizationId],
    );
    const reference = await db.as(other.ownerId, async (s) => {
      const id = await s.value<string>(`select public.create_trip($1::jsonb, 'Criada')`, [
        JSON.stringify({
          ...template,
          organization_id: other.organizationId,
          reference: '',
          planned_departure: '2031-01-10T08:00:00+02:00',
          planned_arrival: '2031-01-11T08:00:00+02:00',
        }),
      ]);
      return s.value<string>('select reference from public.trips where id = $1', [id]);
    });
    expect(reference).toBe(`VG-${year}-${String(max + 1).padStart(4, '0')}`);
  });

  it('hides the counters from the API roles', async () => {
    const error = await db.denied(owner, 'select * from public.reference_counters');
    expect(error.message).toMatch(/permission denied/);
  });
});
