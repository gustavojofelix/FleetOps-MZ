import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestDatabase } from './harness';

describe('route waypoints', () => {
  let db: TestDatabase;
  let org: string;
  let owner: string;

  const addRoute = (origin: string, destination: string, waypoints: string[] | null = null) =>
    db.as(owner, (s) =>
      s.value<string[]>(
        `insert into public.routes (organization_id, origin, destination, distance_km, typical_duration_hours, waypoints)
         values ($1, jsonb_build_object('city', $2::text), jsonb_build_object('city', $3::text), 100, 2, coalesce($4::text[], '{}'))
         returning waypoints`,
        [org, origin, destination, waypoints],
      ),
    );

  beforeAll(async () => {
    db = await TestDatabase.create();
    ({ organizationId: org, ownerId: owner } = await db.createOrganization('Alfa Transportes', 'owner@alfa.test'));
  });

  afterAll(() => db.close());

  it('fills a new route on a known corridor, in both directions', async () => {
    expect(await addRoute('Beira', 'Chimoio')).toEqual(['Beira', 'Dondo', 'Nhamatanda', 'Inchope', 'Chimoio']);
    expect(await addRoute('Chimoio', 'Beira')).toEqual(['Chimoio', 'Inchope', 'Nhamatanda', 'Dondo', 'Beira']);
  });

  it('keeps the waypoints given and leaves unknown corridors empty', async () => {
    expect(await addRoute('Beira', 'Chimoio', ['Beira', 'Chimoio'])).toEqual(['Beira', 'Chimoio']);
    expect(await addRoute('Pemba', 'Montepuez')).toEqual([]);
  });

  it('gives the demo routes their waypoints', async () => {
    await db.as(owner, (s) => s.query(`delete from public.routes`));
    await db.as(owner, (s) => s.query(`select public.seed_demo_data()`));
    const [{ total, empty }] = await db.admin<{ total: number; empty: number }>(
      `select count(*)::int as total, count(*) filter (where cardinality(waypoints) = 0)::int as empty from public.routes where organization_id = $1`,
      [org],
    );
    expect(total).toBeGreaterThan(0);
    expect(empty).toBe(0);
  });
});
