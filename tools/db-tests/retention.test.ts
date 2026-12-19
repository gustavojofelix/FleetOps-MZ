import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

describe('retention', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
  });

  afterAll(() => db.close());

  it('deletes old application errors and notifications, and keeps the recent ones', async () => {
    await db.admin(
      `insert into public.client_errors (user_id, message, occurred_at) values ($1, 'old', now() - interval '91 days'), ($1, 'recent', now() - interval '89 days')`,
      [owner],
    );
    await db.admin(
      `insert into public.notifications (organization_id, category, title_key, message_key, created_at)
       values ($1, 'system', 't', 'm', now() - interval '181 days'), ($1, 'system', 't', 'm', now() - interval '10 days')`,
      [org],
    );

    const [{ result }] = await db.admin<{ result: Record<string, number> }>(`select private.run_retention() as result`);
    expect(result).toEqual({ client_errors: 1, notifications: 1, driver_notifications: 0, driver_devices: 0, trip_positions: 0 });
    expect(await db.admin(`select message from public.client_errors`)).toEqual([{ message: 'recent' }]);
    expect(await db.admin(`select id from public.notifications where organization_id = $1`, [org])).toHaveLength(1);
  });

  it('cannot be run through the API', async () => {
    expect((await db.denied(owner, `select private.run_retention()`)).message).toMatch(/permission denied/);
  });
});
