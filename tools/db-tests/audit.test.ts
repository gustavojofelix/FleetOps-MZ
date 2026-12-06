import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Row, TestDatabase } from './harness';

describe('audit log', () => {
  let db: TestDatabase;
  let orgA: string;
  let ownerA: string;
  let managerA: string;
  let orgB: string;
  let ownerB: string;
  let vehicleId: string;

  const log = (org: string, table?: string) =>
    db.admin<Row>(
      `select * from public.audit_log where organization_id = $1 and ($2::text is null or table_name = $2) order by id`,
      [org, table ?? null],
    );

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: orgA, ownerId: ownerA } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    managerA = await db.addMember(orgA, 'fleet_manager', 'frota@alfa.test');
    ({ organizationId: orgB, ownerId: ownerB } = await db.createOrganization('Beta Cargas', 'owner@beta.test'));
  });

  afterAll(() => db.close());

  it('records who created a record', async () => {
    vehicleId = await db.as(managerA, (s) =>
      s.value<string>(
        `insert into public.vehicles (organization_id, fleet_number, plate_number, make, model, type)
         values ($1, 'F-01', 'ABC-123-MC', 'Scania', 'R450', 'truck_tractor') returning id`,
        [orgA],
      ),
    );
    const [entry] = await log(orgA, 'vehicles');
    expect(entry).toMatchObject({
      record_id: vehicleId,
      record_label: 'ABC-123-MC',
      action: 'insert',
      changed_by: managerA,
      changed_by_name: 'frota@alfa.test',
      changes: null,
    });
    expect(entry['changed_by_member']).toBeTruthy();
  });

  it('records only the columns that changed', async () => {
    await db.as(managerA, (s) => s.query(`update public.vehicles set make = 'Volvo' where id = $1`, [vehicleId]));
    // Saving without changing anything leaves no trace.
    await db.as(managerA, (s) => s.query(`update public.vehicles set make = 'Volvo' where id = $1`, [vehicleId]));
    const entries = await log(orgA, 'vehicles');
    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({ action: 'update', changes: { make: { old: 'Scania', new: 'Volvo' } } });
  });

  it('keeps the deleted record', async () => {
    await db.as(ownerA, (s) => s.query(`delete from public.vehicles where id = $1`, [vehicleId]));
    const entries = await log(orgA, 'vehicles');
    expect(entries[2]).toMatchObject({ action: 'delete', record_label: 'ABC-123-MC', changed_by: ownerA });
    expect((entries[2]['changes'] as Row)['plate_number']).toBe('ABC-123-MC');
  });

  it('records changes to the company settings and to the members', async () => {
    await db.as(ownerA, (s) => s.query(`update public.organizations set display_name = 'Alfa' where id = $1`, [orgA]));
    await db.as(ownerA, (s) =>
      s.query(`update public.organization_members set role = 'dispatcher' where organization_id = $1 and user_id = $2`, [orgA, managerA]),
    );
    expect((await log(orgA, 'organizations')).at(-1)).toMatchObject({ action: 'update', record_id: orgA });
    expect((await log(orgA, 'organization_members')).at(-1)).toMatchObject({
      action: 'update',
      changes: { role: { old: 'fleet_manager', new: 'dispatcher' } },
    });
  });

  it('is read by owner and admin of the company only', async () => {
    const count = (user: string) => db.as(user, async (s) => Number(await s.value(`select count(*) from public.audit_log`)));
    expect(await count(ownerA)).toBeGreaterThan(0);
    expect(await count(managerA)).toBe(0);
    const own = await db.as(ownerB, (s) => s.query(`select distinct organization_id from public.audit_log`));
    expect(own.every((row) => row['organization_id'] === orgB)).toBe(true);
  });

  it('cannot be written or changed through the API', async () => {
    const insert = await db.denied(
      ownerA,
      `insert into public.audit_log (organization_id, table_name, action) values ($1, 'vehicles', 'insert')`,
      [orgA],
    );
    expect(insert.message).toMatch(/permission denied/);
    expect((await db.denied(ownerA, `delete from public.audit_log`)).message).toMatch(/permission denied/);
    expect((await db.denied(ownerA, `update public.audit_log set changed_by_name = 'x'`)).message).toMatch(/permission denied/);
  });

  it('loads the demo scenario without audit rows, and audits what follows', async () => {
    const before = (await log(orgB)).length;
    const loaded = await db.as(ownerB, (s) => s.value<number>(`select public.seed_demo_data()`));
    expect(loaded).toBeGreaterThan(100);
    expect(await log(orgB)).toHaveLength(before);

    await db.as(ownerB, (s) =>
      s.query(`update public.customers set name = name || ' Lda' where id = (select id from public.customers where organization_id = $1 limit 1)`, [orgB]),
    );
    expect(await log(orgB, 'customers')).toHaveLength(1);
  });

  it('stamps history rows with the real author', async () => {
    const [vehicle] = await db.admin<{ id: string }>(`select id from public.vehicles where organization_id = $1 and status = 'available' limit 1`, [orgB]);
    await db.as(ownerB, (s) =>
      s.query(
        `insert into public.vehicle_status_changes (organization_id, vehicle_id, from_status, to_status, changed_by)
         values ($1, $2, 'available', 'maintenance', $3)`,
        [orgB, vehicle.id, ownerA],
      ),
    );
    const [change] = await db.admin<Row>(`select changed_by from public.vehicle_status_changes where vehicle_id = $1 order by created_at desc limit 1`, [vehicle.id]);
    expect(change['changed_by']).toBe(ownerB);
  });
});
