import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLES, Role, TestDatabase } from './harness';

/** Every table that holds data of one organization. */
const TENANT_TABLES = [
  'organization_members',
  'vehicles',
  'vehicle_status_changes',
  'drivers',
  'trailers',
  'customers',
  'routes',
  'trips',
  'trip_events',
  'fuel_records',
  'expenses',
  'maintenance_records',
  'documents',
  'notifications',
];

/** A minimal valid row per table, and the roles allowed to write it. */
const WRITES: { table: string; columns: string; values: string; roles: Role[] }[] = [
  { table: 'vehicles', columns: 'plate_number, type', values: `'T-{n}', 'truck_tractor'`, roles: ['owner', 'admin', 'fleet_manager'] },
  { table: 'drivers', columns: 'first_name', values: `'Driver {n}'`, roles: ['owner', 'admin', 'fleet_manager'] },
  { table: 'trailers', columns: 'plate_number, type', values: `'R-{n}', 'flatbed'`, roles: ['owner', 'admin', 'fleet_manager'] },
  {
    table: 'customers',
    columns: 'name, segment',
    values: `'Customer {n}', 'mining'`,
    roles: ['owner', 'admin', 'fleet_manager', 'dispatcher', 'finance'],
  },
];

describe('tenancy and roles', () => {
  let db: TestDatabase;
  let orgA: string;
  let orgB: string;
  let ownerB: string;
  const members = {} as Record<Role, string>;

  beforeAll(async () => {
    db = await TestDatabase.create();
    const a = await db.createOrganization('Alfa Transportes', 'owner@alfa.test');
    orgA = a.organizationId;
    members.owner = a.ownerId;
    for (const role of ROLES.filter((r) => r !== 'owner')) members[role] = await db.addMember(orgA, role, `${role}@alfa.test`);
    await db.as(a.ownerId, (s) => s.query('select public.seed_demo_data()'));

    const b = await db.createOrganization('Beta Cargas', 'owner@beta.test');
    orgB = b.organizationId;
    ownerB = b.ownerId;
  });

  afterAll(() => db.close());

  it('seeds the demo scenario into the organization', async () => {
    for (const table of TENANT_TABLES) {
      const [{ count }] = await db.admin<{ count: number }>(`select count(*)::int as count from public.${table} where organization_id = $1`, [orgA]);
      expect(count, table).toBeGreaterThan(0);
    }
  });

  describe.each(TENANT_TABLES)('%s', (table) => {
    it('is readable by every member who may see it', async () => {
      // The dispatcher does not see costs (role-visibility.test.ts).
      const readers = ROLES.filter((role) => role !== 'dispatcher' || !['fuel_records', 'expenses'].includes(table));
      for (const role of readers) {
        const count = await db.as(members[role], (s) => s.value<number>(`select count(*)::int from public.${table}`));
        expect(count, role).toBeGreaterThan(0);
      }
    });

    it('shows nothing of another organization', async () => {
      const count = await db.as(ownerB, (s) => s.value<number>(`select count(*)::int from public.${table} where organization_id = $1`, [orgA]));
      expect(count).toBe(0);
    });

    it('is closed to anonymous requests', async () => {
      const error = await db.denied(null, `select count(*) from public.${table}`);
      expect(error.message).toMatch(/permission denied/);
    });
  });

  describe.each(WRITES)('writing $table', ({ table, columns, values, roles }) => {
    it.each(ROLES)('as %s', async (role) => {
      const sql = `insert into public.${table} (organization_id, ${columns}) values ($1, ${values.replaceAll('{n}', role)}) returning id`;
      if (roles.includes(role)) {
        const id = await db.as(members[role], (s) => s.value<string>(sql, [orgA]));
        expect(id).toBeTruthy();
      } else {
        const error = await db.denied(members[role], sql, [orgA]);
        expect(error.message).toMatch(/row-level security/);
      }
    });

    it('cannot be written into another organization', async () => {
      const sql = `insert into public.${table} (organization_id, ${columns}) values ($1, ${values.replaceAll('{n}', 'intruder')})`;
      const error = await db.denied(ownerB, sql, [orgA]);
      expect(error.message).toMatch(/row-level security/);
    });

    it('cannot be changed or deleted from another organization', async () => {
      const before = await db.admin(`select count(*)::int as count from public.${table} where organization_id = $1`, [orgA]);
      const affected = await db.as(ownerB, async (s) => [
        (await s.query(`update public.${table} set updated_at = now() where organization_id = $1 returning id`, [orgA])).length,
        (await s.query(`delete from public.${table} where organization_id = $1 returning id`, [orgA])).length,
      ]);
      expect(affected).toEqual([0, 0]);
      expect(await db.admin(`select count(*)::int as count from public.${table} where organization_id = $1`, [orgA])).toEqual(before);
    });
  });

  describe('members', () => {
    it('cannot promote themselves', async () => {
      const changed = await db.as(members.viewer, (s) =>
        s.query(`update public.organization_members set role = 'admin' where user_id = $1 returning id`, [members.viewer]),
      );
      expect(changed).toHaveLength(0);
    });

    it('cannot be made owner by an admin', async () => {
      const error = await db.denied(members.admin, `update public.organization_members set role = 'owner' where user_id = $1`, [members.viewer]);
      expect(error.message).toMatch(/row-level security|duplicate key/);
    });

    it('only see organizations they belong to', async () => {
      const ids = await db.as(ownerB, (s) => s.query<{ id: string }>('select id from public.organizations'));
      expect(ids.map((row) => row.id)).toEqual([orgB]);
    });
  });
});
