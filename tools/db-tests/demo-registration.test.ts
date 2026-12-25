import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ROLES, Row, TestDatabase } from './harness';

const registration = (changes: Record<string, unknown> = {}) =>
  JSON.stringify({
    companyName: 'Transportes Púnguè',
    fullName: 'Ana Sitoe',
    phone: '+258 84 000 0000',
    taxId: '400123456',
    city: 'Beira',
    truckCount: 14,
    officeUsers: '3-5',
    currentTools: ['excel', 'whatsapp'],
    previousSystem: '',
    switchReasons: ['margin', 'fuel'],
    notes: '',
    offer: 'pilot',
    paymentMethod: 'mpesa',
    ...changes,
  });

describe('demonstration sandboxes', () => {
  let db: TestDatabase;
  let visitor: string;
  let org: string;
  let other: string;
  const start = (user: string, role = 'owner') => db.as(user, (s) => s.value<string>(`select public.start_demo($1)`, [role]));
  const myRole = (user: string) => db.as(user, (s) => s.value<string>(`select role from public.organization_members where user_id = auth.uid()`));

  beforeAll(async () => {
    db = await TestDatabase.create();
    visitor = await db.createVisitor();
    other = await db.createVisitor();
    org = await start(visitor, 'dispatcher');
    await start(other);
  });
  afterAll(() => db.close());

  it('gives each visitor their own company with the demo scenario', async () => {
    const vehicles = await db.as(visitor, (s) => s.query<{ organization_id: string }>(`select organization_id from public.vehicles`));
    expect(vehicles.length).toBeGreaterThan(20);
    expect(new Set(vehicles.map((v) => v.organization_id))).toEqual(new Set([org]));
    expect(await start(visitor, 'dispatcher')).toBe(org);
  });

  it('applies the real rules of the chosen role, and switches between all of them', async () => {
    const addVehicle = `insert into public.vehicles (organization_id, plate_number, type) values ($1, 'DEMO-1', 'truck_tractor')`;
    expect(await myRole(visitor)).toBe('dispatcher');
    expect((await db.denied(visitor, addVehicle, [org])).message).toMatch(/row-level security/);
    for (const role of ROLES) {
      await db.as(visitor, (s) => s.query(`select public.switch_demo_role($1)`, [role]));
      expect(await myRole(visitor)).toBe(role);
    }
    await db.as(visitor, (s) => s.query(`select public.switch_demo_role('fleet_manager')`));
    await db.as(visitor, (s) => s.query(addVehicle, [org]));
    expect(await myRole(other)).toBe('owner');
  });

  it('is only for visitors without an account, and gives them no real company', async () => {
    const { ownerId } = await db.createOrganization('Alfa', 'owner@alfa.test');
    expect((await db.denied(ownerId, `select public.start_demo()`)).message).toMatch(/without an account/);
    expect((await db.denied(ownerId, `select public.switch_demo_role('admin')`)).message).toMatch(/no demonstration/);
    expect((await db.denied(null, `select public.start_demo()`)).message).toMatch(/permission denied/);
    const fresh = await db.createVisitor();
    expect((await db.denied(fresh, `select public.create_organization('X', 'Y')`)).message).toMatch(/account is needed/);
    expect((await db.denied(fresh, `select public.register_company($1::jsonb)`, [registration()])).message).toMatch(/account is needed/);
  });

  it('keeps invitations, files and driver logins inside the sandbox', async () => {
    await db.as(visitor, (s) => s.query(`select public.switch_demo_role('owner')`));
    await db.as(visitor, (s) =>
      s.query(`insert into public.organization_members (organization_id, full_name, email, role, status) values ($1, '', 'real@empresa.test', 'admin', 'invited')`, [org]),
    );
    const person = await db.createUser('real@empresa.test');
    expect(await db.as(person, (s) => s.value<number>(`select public.claim_invitations()`))).toBe(0);
    expect((await db.denied(visitor, `insert into storage.objects (bucket_id, name) values ('files', $1)`, [`${org}/company/${org}/logo.png`])).message).toMatch(/row-level security/);
    const driver = await db.as(visitor, (s) => s.value<string>(`select id from public.drivers limit 1`));
    expect((await db.denied(visitor, `select public.driver_access_target($1)`, [driver])).message).toMatch(/can manage driver access/);
  });

  it('deletes sandboxes after 24 hours, with their visitors, and nothing else', async () => {
    const companies = await db.admin(`select id from public.organizations where display_name = 'Alfa'`);
    await db.admin(`update private.demo_sandboxes set created_at = now() - interval '25 hours' where organization_id = $1`, [org]);
    await db.admin(`update auth.users set created_at = now() - interval '25 hours'`);
    expect((await db.denied(visitor, `select private.purge_demos()`)).message).toMatch(/permission denied/);
    expect(await db.admin(`select private.purge_demos() as n`)).toEqual([{ n: 1 }]);
    expect(await db.admin(`select 1 from public.organizations where id = $1`, [org])).toHaveLength(0);
    expect(await db.admin(`select 1 from public.vehicles where organization_id = $1`, [org])).toHaveLength(0);
    expect(await db.admin(`select id from auth.users where is_anonymous`)).toEqual([{ id: other }]);
    expect(await db.admin(`select id from public.organizations where display_name = 'Alfa'`)).toEqual(companies);
    expect(await db.admin(`select 1 from auth.users where email = 'owner@alfa.test'`)).toHaveLength(1);
  });
});

describe('company registration', () => {
  let db: TestDatabase;
  let ana: string;
  let org: string;
  let admin: string;

  beforeAll(async () => {
    db = await TestDatabase.create();
    ana = await db.createUser('ana@pungue.test', 'Ana Sitoe');
    admin = await db.createUser('suporte@fleetops.test');
    await db.admin(`insert into private.platform_admins (user_id) values ($1)`, [admin]);
    org = await db.as(ana, (s) => s.value<string>(`select public.register_company($1::jsonb)`, [registration()]));
  });
  afterAll(() => db.close());

  it('creates the company on trial with a pending application', async () => {
    const [company] = await db.as(ana, (s) => s.query<Row>(`select display_name, tax_id, city, phone from public.organizations`));
    expect(company).toEqual({ display_name: 'Transportes Púnguè', tax_id: '400123456', city: 'Beira', phone: '+258 84 000 0000' });
    const [row] = await db.as(ana, (s) => s.query<Row>(`select * from public.company_registrations`));
    expect(row).toMatchObject({ offer: 'pilot', payment_method: 'mpesa', application_status: 'pending', truck_count: 14, current_tools: ['excel', 'whatsapp'] });
    expect(await db.admin(`select status from public.subscriptions where organization_id = $1`, [org])).toEqual([{ status: 'trial' }]);
  });

  it('returns the same company when it is sent twice', async () => {
    expect(await db.as(ana, (s) => s.value(`select public.register_company($1::jsonb)`, [registration({ companyName: 'Outra' })]))).toBe(org);
  });

  it('refuses answers outside the lists and leaves no company behind', async () => {
    const user = await db.createUser('x@x.test');
    await db.denied(user, `select public.register_company($1::jsonb)`, [registration({ switchReasons: ['hack'] })]);
    await db.denied(user, `select public.register_company($1::jsonb)`, [registration({ truckCount: 0 })]);
    await db.denied(user, `select public.register_company($1::jsonb)`, [registration({ companyName: ' ' })]);
    expect(await db.admin(`select 1 from public.organization_members where user_id = $1`, [user])).toHaveLength(0);
  });

  it('keeps no payment method for the free trial', async () => {
    const user = await db.createUser('trial@x.test');
    await db.as(user, (s) => s.query(`select public.register_company($1::jsonb)`, [registration({ offer: 'trial' })]));
    expect(await db.as(user, (s) => s.query(`select payment_method, application_status from public.company_registrations`))).toEqual([
      { payment_method: null, application_status: 'none' },
    ]);
  });

  it('is read by the managers of the company only, and answered by the platform', async () => {
    const dispatcher = await db.addMember(org, 'dispatcher', 'd@pungue.test');
    expect(await db.as(dispatcher, (s) => s.query(`select 1 from public.company_registrations`))).toHaveLength(0);
    expect((await db.denied(ana, `update public.company_registrations set application_status = 'accepted'`)).message).toMatch(/permission denied/);
    expect((await db.denied(ana, `select public.platform_set_application($1, 'accepted')`, [org])).message).toMatch(/platform administrators only/);
    await db.as(admin, (s) => s.query(`select public.platform_set_application($1, 'accepted')`, [org]));

    await db.as(await db.createVisitor(), (s) => s.query(`select public.start_demo()`));
    const companies = await db.as(admin, (s) => s.value<Row[]>(`select public.platform_organizations()`));
    expect(companies.map((c) => c['display_name']).sort()).toEqual(['Transportes Púnguè', 'Transportes Púnguè']);
    expect(companies.find((c) => c['id'] === org)?.['registration']).toMatchObject({ application_status: 'accepted', truck_count: 14 });
  });
});
