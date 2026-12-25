import { PGlite, Transaction } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * In-process Postgres (PGlite) with every migration applied, for testing Row Level Security,
 * triggers and RPCs without Docker. Only what the migrations use from Supabase is stubbed:
 * the roles, `auth.users` / `auth.uid()` and the storage tables.
 */

const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase', 'migrations');

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;

  create schema auth;
  create table auth.users (
    id                 uuid primary key default gen_random_uuid(),
    email              text unique,
    email_confirmed_at timestamptz,
    raw_user_meta_data jsonb not null default '{}',
    is_anonymous       boolean not null default false,
    created_at         timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;

  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
  create table storage.objects (
    id        uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name      text not null
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects to authenticated, service_role;

  -- Supabase grants everything in schema public to the API roles; RLS is what restricts access.
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export type Row = Record<string, unknown>;

/** Runs SQL as one signed-in user (or as `anon` when the user id is null). */
export interface Session {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** First column of the first row. */
  value<T = unknown>(sql: string, params?: unknown[]): Promise<T>;
}

export class TestDatabase {
  private constructor(private readonly db: PGlite) {}

  /** A fresh database with the Supabase stub and every migration applied, in file-name order. */
  static async create(): Promise<TestDatabase> {
    const db = new PGlite();
    await db.exec(SUPABASE_STUB);
    for (const file of readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith('.sql')).sort()) {
      try {
        await db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'));
      } catch (error) {
        throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
      }
    }
    return new TestDatabase(db);
  }

  close(): Promise<void> {
    return this.db.close();
  }

  /** Superuser access, bypassing RLS: for arranging data and asserting what was really stored. */
  async admin<T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.db.query<T>(sql, params)).rows;
  }

  /** Creates a confirmed auth user and returns its id. */
  async createUser(email: string, fullName = ''): Promise<string> {
    const [user] = await this.admin<{ id: string }>(
      `insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
       values ($1, now(), jsonb_build_object('full_name', $2::text)) returning id`,
      [email, fullName],
    );
    return user.id;
  }

  /** A visitor of the demonstration: signed in anonymously, without e-mail. */
  async createVisitor(): Promise<string> {
    const [user] = await this.admin<{ id: string }>(`insert into auth.users (is_anonymous) values (true) returning id`);
    return user.id;
  }

  /**
   * Runs `work` in one transaction as the given user through the `authenticated` role (`anon`
   * when the id is null), exactly as a request through the API would. Commits on success.
   */
  as<T>(userId: string | null, work: (session: Session) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
      return work(sessionOf(tx));
    }) as Promise<T>;
  }

  /** Resolves with the error a statement raises for that user; fails the test if it succeeds. */
  async denied(userId: string | null, sql: string, params: unknown[] = []): Promise<Error> {
    try {
      await this.as(userId, (session) => session.query(sql, params));
    } catch (error) {
      return error as Error;
    }
    throw new Error(`Expected the statement to be rejected: ${sql}`);
  }

  /** Adds an active member with a login to an organization and returns the new user's id. */
  async addMember(organizationId: string, role: string, email: string): Promise<string> {
    const userId = await this.createUser(email);
    await this.admin(
      `insert into public.organization_members (organization_id, user_id, full_name, email, role, status)
       values ($1, $2, $3, $3, $4, 'active')`,
      [organizationId, userId, email, role],
    );
    return userId;
  }

  /** A new organization owned by a new user. */
  async createOrganization(name: string, ownerEmail: string): Promise<{ organizationId: string; ownerId: string }> {
    const ownerId = await this.createUser(ownerEmail, 'Owner');
    const organizationId = await this.as(ownerId, (session) =>
      session.value<string>(`select public.create_organization($1, 'Owner')`, [name]),
    );
    return { organizationId, ownerId };
  }
}

function sessionOf(tx: Transaction): Session {
  const query = async <T extends Row = Row>(sql: string, params: unknown[] = []): Promise<T[]> => (await tx.query<T>(sql, params)).rows;
  return {
    query,
    value: async <T = unknown>(sql: string, params: unknown[] = []): Promise<T> => {
      const [row] = await query(sql, params);
      return Object.values(row ?? {})[0] as T;
    },
  };
}

/** The six roles a member can have, most to least privileged. */
export const ROLES = ['owner', 'admin', 'fleet_manager', 'dispatcher', 'finance', 'viewer'] as const;
export type Role = (typeof ROLES)[number];
