import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Row, TestDatabase } from './harness';

describe('platform administration and client errors', () => {
  let db: TestDatabase;
  let orgA: string;
  let ownerA: string;
  let orgB: string;
  let admin: string;

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: orgA, ownerId: ownerA } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
    ({ organizationId: orgB } = await db.createOrganization('Beta Cargas', 'owner@beta.test'));
    admin = await db.createUser('suporte@fleetops.test');
    await db.admin(`insert into private.platform_admins (user_id) values ($1)`, [admin]);
  });

  afterAll(() => db.close());

  const logError = (user: string | null, message: string, organization: string | null = null) =>
    db.as(user, (s) => s.query(`select public.log_client_error($1, 'stack', 'context', '/trips', '1.0.0', 'agent', $2)`, [message, organization]));

  it('tells platform administrators from everybody else', async () => {
    expect(await db.as(admin, (s) => s.value(`select public.is_platform_admin()`))).toBe(true);
    expect(await db.as(ownerA, (s) => s.value(`select public.is_platform_admin()`))).toBe(false);
  });

  it('cannot be granted through the API', async () => {
    const error = await db.denied(ownerA, `insert into private.platform_admins (user_id) values ($1)`, [ownerA]);
    expect(error.message).toMatch(/permission denied/);
  });

  it('logs an error with the user and their company, capped in size', async () => {
    await logError(ownerA, 'x'.repeat(2000), orgA);
    const [row] = await db.admin<Row>(`select * from public.client_errors order by id desc limit 1`);
    expect(row).toMatchObject({ user_id: ownerA, organization_id: orgA, context: 'context', url: '/trips', app_version: '1.0.0' });
    expect((row['message'] as string).length).toBe(500);
  });

  it('does not accept a company the user does not belong to', async () => {
    await logError(ownerA, 'other company', orgB);
    const [row] = await db.admin<Row>(`select organization_id from public.client_errors order by id desc limit 1`);
    expect(row['organization_id']).toBeNull();
  });

  it('ignores visitors and stops a user stuck in an error loop', async () => {
    await expect(logError(null, 'anonymous')).rejects.toThrow(/permission denied/);
    for (let i = 0; i < 30; i++) await logError(ownerA, `loop ${i}`, orgA);
    const [{ count }] = await db.admin<{ count: number }>(`select count(*)::int as count from public.client_errors where user_id = $1`, [ownerA]);
    expect(count).toBe(20);
  });

  it('is read and cleared by platform administrators only', async () => {
    expect((await db.denied(ownerA, `select * from public.client_errors`)).message).toMatch(/permission denied/);
    expect((await db.denied(ownerA, `select public.platform_client_errors()`)).message).toMatch(/platform administrators only/);
    expect((await db.denied(ownerA, `select public.platform_clear_client_errors()`)).message).toMatch(/platform administrators only/);

    const page = await db.as(admin, (s) => s.value<{ total: number; items: Row[] }>(`select public.platform_client_errors(5, 0)`));
    expect(page.total).toBe(20);
    expect(page.items).toHaveLength(5);
    expect(page.items[0]).toMatchObject({ user_email: 'owner@alfa.test', organization_name: 'Alfa Transportes' });

    expect(await db.as(admin, (s) => s.value(`select public.platform_clear_client_errors()`))).toBe(20);
  });
});
