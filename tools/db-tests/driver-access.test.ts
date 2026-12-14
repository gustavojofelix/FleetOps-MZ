import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

type Json = Record<string, any>;

describe('driver access (FleetOps Driver app)', () => {
  let db: TestDatabase;
  let orgA: string;
  let ownerA: string;
  let fleetManager: string;
  let dispatcher: string;
  let ownerB: string;
  /** A driver of organization A with trips, and the login linked to them. */
  let driverId: string;
  let driverUser: string;

  /** What the service role does in the `driver-access` edge function. */
  const link = (driver: string, user: string | null) =>
    db.admin(`update public.drivers set user_id = $2, access_granted_at = case when $2::uuid is null then null else now() end where id = $1`, [driver, user]);

  beforeAll(async () => {
    db = await TestDatabase.create();
    const a = await db.createOrganization('Alfa Transportes', 'owner@alfa.test');
    orgA = a.organizationId;
    ownerA = a.ownerId;
    await db.as(ownerA, (s) => s.query('select public.seed_demo_data()'));
    fleetManager = await db.addMember(orgA, 'fleet_manager', 'fleet@alfa.test');
    dispatcher = await db.addMember(orgA, 'dispatcher', 'dispatch@alfa.test');

    const b = await db.createOrganization('Beta Cargas', 'owner@beta.test');
    ownerB = b.ownerId;

    [{ driver_id: driverId }] = await db.admin<{ driver_id: string }>(
      `select driver_id from public.trips where organization_id = $1 group by driver_id order by count(*) desc limit 1`,
      [orgA],
    );
    driverUser = await db.createUser('258840000001@drivers.test');
    await link(driverId, driverUser);
  });

  afterAll(() => db.close());

  describe('the link to a login', () => {
    it('cannot be set by a member, whatever the role', async () => {
      const other = await db.createUser('someone@else.test');
      const [{ id: unlinked }] = await db.admin<{ id: string }>(`select id from public.drivers where organization_id = $1 and user_id is null limit 1`, [orgA]);
      for (const member of [ownerA, fleetManager]) {
        const error = await db.denied(member, `update public.drivers set user_id = $2 where id = $1`, [unlinked, other]);
        expect(error.message).toMatch(/driver-access function/);
      }
      const error = await db.denied(ownerA, `insert into public.drivers (organization_id, first_name, user_id) values ($1, 'Intruso', $2)`, [orgA, other]);
      expect(error.message).toMatch(/driver-access function/);
    });

    it('does not get in the way of editing the driver', async () => {
      const rows = await db.as(fleetManager, (s) => s.query(`update public.drivers set notes = 'ok' where id = $1 returning user_id`, [driverId]));
      expect(rows).toEqual([{ user_id: driverUser }]);
    });

    it('is one driver per login', async () => {
      const [{ id: second }] = await db.admin<{ id: string }>(`select id from public.drivers where organization_id = $1 and id <> $2 limit 1`, [orgA, driverId]);
      await expect(link(second, driverUser)).rejects.toThrow(/drivers_user_id_idx/);
    });
  });

  describe('driver_access_target', () => {
    const target = (user: string) => db.as(user, (s) => s.value<Json>(`select public.driver_access_target($1)`, [driverId]));

    it('answers the roles that manage drivers', async () => {
      for (const member of [ownerA, fleetManager]) {
        expect(await target(member)).toMatchObject({ driverId, organizationId: orgA, userId: driverUser });
      }
    });

    it('refuses the other roles', async () => {
      await expect(target(dispatcher)).rejects.toThrow(/only owner, admin or fleet manager/);
    });

    it('does not find a driver of another organization', async () => {
      await expect(target(ownerB)).rejects.toThrow(/not found/);
    });
  });

  describe('what the driver reads', () => {
    it('their own profile, company and vehicle', async () => {
      const profile = await db.as(driverUser, (s) => s.value<Json>('select public.driver_profile()'));
      expect(profile['driver'].id).toBe(driverId);
      expect(profile['organization']).toMatchObject({ id: orgA, displayName: 'Alfa Transportes' });
      expect(profile['driver']).not.toHaveProperty('nationalId');
    });

    it('only their own trips, without revenue', async () => {
      const trips = await db.as(driverUser, (s) => s.value<Json[]>('select public.driver_trips()'));
      const expected = await db.admin<{ id: string }>(
        `select id from public.trips where driver_id = $1
           and (status not in ('completed', 'cancelled') or planned_departure > now() - interval '180 days')`,
        [driverId],
      );
      expect(trips.length).toBeGreaterThan(0);
      expect(trips.map((trip) => trip['id']).sort()).toEqual(expected.map((row) => row.id).sort());
      for (const trip of trips) {
        expect(trip['customerName']).toBeTruthy();
        expect(trip['vehicle'].plateNumber).toBeTruthy();
        expect(Object.keys(trip).filter((key) => /revenue/i.test(key))).toEqual([]);
      }
    });

    it('only what changed since the last refresh', async () => {
      const none = await db.as(driverUser, (s) => s.value<Json[]>(`select public.driver_trips(now() + interval '1 minute')`));
      expect(none).toEqual([]);
    });

    it('nothing straight from the tables of the company', async () => {
      for (const table of ['organizations', 'drivers', 'trips', 'trip_events', 'customers', 'vehicles', 'expenses', 'fuel_records', 'documents']) {
        const count = await db.as(driverUser, (s) => s.value<number>(`select count(*)::int from public.${table}`));
        expect(count, table).toBe(0);
      }
    });

    it('is refused to members and to anonymous requests', async () => {
      expect((await db.denied(ownerA, 'select public.driver_profile()')).message).toMatch(/no driver access/);
      expect((await db.denied(ownerA, 'select public.driver_trips()')).message).toMatch(/no driver access/);
      expect((await db.denied(null, 'select public.driver_profile()')).message).toMatch(/permission denied/);
    });
  });

  describe('a driver login', () => {
    it('cannot start an organization', async () => {
      const error = await db.denied(driverUser, `select public.create_organization('Minha Empresa', 'Motorista')`);
      expect(error.message).toMatch(/driver login cannot be a member/);
      expect(await db.admin(`select 1 from public.organizations where display_name = 'Minha Empresa'`)).toEqual([]);
    });

    it('loses access while the driver is inactive', async () => {
      await db.admin(`update public.drivers set status = 'inactive' where id = $1`, [driverId]);
      expect((await db.denied(driverUser, 'select public.driver_trips()')).message).toMatch(/no driver access/);
      await db.admin(`update public.drivers set status = 'active' where id = $1`, [driverId]);
      expect(await db.as(driverUser, (s) => s.value<Json>('select public.driver_profile()'))).toBeTruthy();
    });

    it('is unlinked when the Auth user is deleted', async () => {
      await db.admin(`delete from auth.users where id = $1`, [driverUser]);
      expect(await db.admin(`select user_id from public.drivers where id = $1`, [driverId])).toEqual([{ user_id: null }]);
    });
  });
});
