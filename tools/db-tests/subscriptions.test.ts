import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Row, TestDatabase } from './harness';

interface Overview {
  status: string;
  writable: boolean;
  planCode: string | null;
  vehicleLimit: number | null;
  vehiclesUsed: number;
  trialEndsOn: string | null;
}

type DatabaseError = Error & { code?: string };

describe('plans and subscriptions', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;
  let finance: string;
  let viewer: string;
  let otherOrg: string;
  let otherOwner: string;
  let admin: string;

  const addVehicle = (plate: string, status = 'available') =>
    db.as(owner, (s) =>
      s.value<string>(`insert into public.vehicles (organization_id, plate_number, type, status) values ($1, $2, 'truck_tractor', $3) returning id`, [
        org,
        plate,
        status,
      ]),
    );
  const overview = () => db.as(owner, (s) => s.value<Overview>(`select public.subscription_overview($1)`, [org]));
  const setSubscription = (status: string, plan: string | null, trialEnds: string | null, periodEnd: string | null) =>
    db.as(admin, (s) => s.query(`select public.platform_set_subscription($1, $2, $3, $4::date, $5::date)`, [org, status, plan, trialEnds, periodEnd]));

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    ({ organizationId: otherOrg, ownerId: otherOwner } = await db.createOrganization('Beta Cargas', 'owner@beta.test'));
    finance = await db.addMember(org, 'finance', 'finance@alfa.test');
    viewer = await db.addMember(org, 'viewer', 'viewer@alfa.test');
    admin = await db.createUser('suporte@fleetops.test');
    await db.admin(`insert into private.platform_admins (user_id) values ($1)`, [admin]);
  });

  afterAll(() => db.close());

  it('starts every new company on a 30-day trial without limits', async () => {
    expect(await overview()).toMatchObject({ status: 'trial', writable: true, planCode: null, vehicleLimit: null, vehiclesUsed: 0 });
    const [{ days }] = await db.admin<{ days: number }>(`select (trial_ends_on - current_date)::int as days from public.subscriptions where organization_id = $1`, [org]);
    expect(days).toBeGreaterThanOrEqual(29);
    expect(days).toBeLessThanOrEqual(31);
  });

  it('shows the subscription to its members only, and nobody changes it through the API', async () => {
    expect(await db.as(viewer, (s) => s.query(`select * from public.subscriptions`))).toHaveLength(1);
    expect((await db.denied(otherOwner, `select public.subscription_overview($1)`, [org])).message).toMatch(/not a member/);
    expect((await db.denied(owner, `update public.subscriptions set status = 'active', plan_code = 'enterprise'`)).message).toMatch(/permission denied/);
    expect((await db.denied(owner, `update public.plans set vehicle_limit = null`)).message).toMatch(/permission denied/);
    expect((await db.denied(owner, `select public.platform_set_subscription($1, 'active', 'enterprise')`, [org])).message).toMatch(/platform administrators only/);
    expect((await db.denied(owner, `select public.platform_organizations()`)).message).toMatch(/platform administrators only/);
    expect((await db.denied(owner, `select public.platform_record_payment($1, 100, 'MZN', current_date)`, [org])).message).toMatch(/platform administrators only/);
    expect((await db.denied(owner, `select public.platform_save_plan('free', 'Free')`)).message).toMatch(/platform administrators only/);
  });

  it('lists the plans to signed-in users', async () => {
    const plans = await db.as(viewer, (s) => s.query<Row>(`select code, vehicle_limit from public.plans order by sort_order`));
    expect(plans).toEqual([
      { code: 'base', vehicle_limit: 10 },
      { code: 'professional', vehicle_limit: 30 },
      { code: 'enterprise', vehicle_limit: null },
    ]);
  });

  it('limits the vehicles in service to the plan, counting inactive ones out', async () => {
    await db.as(admin, (s) => s.query(`select public.platform_save_plan('tiny', 'Tiny', 2)`));
    await addVehicle('AAA-001');
    await addVehicle('AAA-002');
    const third = await addVehicle('AAA-003'); // trial: no limit
    await setSubscription('active', 'tiny', null, null);
    expect(await overview()).toMatchObject({ status: 'active', vehicleLimit: 2, vehiclesUsed: 3 });

    const error: DatabaseError = await db.denied(owner, `insert into public.vehicles (organization_id, plate_number, type) values ($1, 'AAA-004', 'truck_tractor')`, [org]);
    expect(error.code).toBe('FL001');

    // Inactive vehicles are free; putting one back in service needs room.
    await addVehicle('AAA-005', 'inactive');
    await db.as(owner, (s) => s.query(`update public.vehicles set status = 'inactive' where id = $1`, [third]));
    await db.as(owner, (s) => s.query(`update public.vehicles set odometer_km = 10 where plate_number = 'AAA-001'`));
    const back: DatabaseError = await db.denied(owner, `update public.vehicles set status = 'available' where id = $1`, [third]);
    expect(back.code).toBe('FL001');
    // Another company is not affected.
    await db.as(otherOwner, (s) => s.query(`insert into public.vehicles (organization_id, plate_number, type) values ($1, 'BBB-001', 'truck_tractor')`, [otherOrg]));
  });

  it('makes an expired company read-only in the database', async () => {
    await setSubscription('active', 'enterprise', null, '2020-01-31');
    expect(await overview()).toMatchObject({ status: 'expired', writable: false });

    expect(await db.as(viewer, (s) => s.query(`select id from public.vehicles`))).not.toHaveLength(0);
    const insert = await db.denied(owner, `insert into public.vehicles (organization_id, plate_number, type) values ($1, 'AAA-009', 'truck_tractor')`, [org]);
    expect(insert.message).toMatch(/row-level security/);
    expect(await db.as(owner, (s) => s.query(`update public.vehicles set notes = 'x' where organization_id = $1 returning id`, [org]))).toHaveLength(0);
    expect(await db.as(owner, (s) => s.query(`delete from public.vehicles where organization_id = $1 returning id`, [org]))).toHaveLength(0);
    expect((await db.denied(owner, `insert into public.customers (organization_id, name) values ($1, 'Novo')`, [org])).message).toMatch(/row-level security/);
    expect((await db.denied(owner, `select public.seed_demo_data()`)).message).toMatch(/does not allow changes/);

    // The company itself and its users can still be managed.
    expect(await db.as(owner, (s) => s.query(`update public.organizations set phone = '+258 84 000 0000' where id = $1 returning id`, [org]))).toHaveLength(1);
    expect(
      await db.as(owner, (s) => s.query(`update public.organization_members set job_title = 'Contabilista' where organization_id = $1 and role = 'finance' returning id`, [org])),
    ).toHaveLength(1);
    // Other companies keep working.
    await db.as(otherOwner, (s) => s.query(`insert into public.vehicles (organization_id, plate_number, type) values ($1, 'BBB-002', 'truck_tractor')`, [otherOrg]));
  });

  it('expires a trial after its last day, and blocks a cancelled company', async () => {
    await setSubscription('trial', null, '2020-01-31', null);
    expect(await overview()).toMatchObject({ status: 'expired', writable: false });
    await setSubscription('trial', null, '2999-01-31', null);
    expect(await overview()).toMatchObject({ status: 'trial', writable: true });
    await setSubscription('cancelled', 'base', null, '2999-01-31');
    expect(await overview()).toMatchObject({ status: 'cancelled', writable: false });
  });

  it('activates the subscription when a payment for a period is recorded', async () => {
    await setSubscription('expired', 'enterprise', null, '2020-01-31');
    await db.as(admin, (s) =>
      s.query(`select public.platform_record_payment($1, 15000, 'MZN', current_date, 'bank_transfer', 'TRF-1', current_date, (current_date + 30))`, [org]),
    );
    expect(await overview()).toMatchObject({ status: 'active', writable: true, planCode: 'enterprise' });
    await db.as(owner, (s) => s.query(`update public.vehicles set notes = 'ok' where plate_number = 'AAA-001'`));

    expect(await db.as(finance, (s) => s.query(`select reference from public.subscription_payments`))).toEqual([{ reference: 'TRF-1' }]);
    expect(await db.as(viewer, (s) => s.query(`select reference from public.subscription_payments`))).toHaveLength(0);
    expect(await db.as(otherOwner, (s) => s.query(`select reference from public.subscription_payments`))).toHaveLength(0);
    expect(await db.as(admin, (s) => s.query(`select reference from public.platform_payments($1)`, [org]))).toHaveLength(1);
  });

  it('gives platform administrators every company with its usage', async () => {
    const companies = await db.as(admin, (s) => s.value<Row[]>(`select public.platform_organizations()`));
    expect(companies).toHaveLength(2);
    const alfa = companies.find((company) => company['id'] === org);
    expect(alfa).toMatchObject({ display_name: 'Alfa Transportes', owner_email: 'owner@alfa.test', members: 3, status: 'active', plan_code: 'enterprise' });
    expect(alfa?.['last_payment_on']).not.toBeNull();
  });
});
