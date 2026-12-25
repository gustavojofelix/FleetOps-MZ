import { SupabaseClient, createClient } from '@supabase/supabase-js';
import { Page } from '@playwright/test';

/** Local Supabase only: these are the keys every local instance starts with. */
const API_URL = process.env['API_URL'] ?? 'http://127.0.0.1:54321';
const SERVICE_ROLE_KEY =
  process.env['SERVICE_ROLE_KEY'] ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API_URL)) {
  throw new Error(`The end-to-end tests only run against a local Supabase, not ${API_URL}.`);
}

/** Bypasses RLS: what a platform administrator or the SQL editor would do. */
export function adminClient(): SupabaseClient {
  return createClient(API_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Ends the subscription of a company, as if its trial had run out. */
export async function expireCompany(displayName: string): Promise<void> {
  const admin = adminClient();
  const { data, error } = await admin.from('organizations').select('id').eq('display_name', displayName).single();
  if (error) throw new Error(`Company "${displayName}" not found: ${error.message}`);
  const update = await admin.from('subscriptions').update({ status: 'expired' }).eq('organization_id', data.id).select('organization_id');
  if (update.error || !update.data?.length) throw new Error(`Could not expire "${displayName}": ${update.error?.message ?? 'no subscription row'}`);
}

/** A different company and user on every run, so runs do not depend on a clean database. */
export function newAccount(): { company: string; fullName: string; email: string; password: string } {
  const stamp = Date.now().toString(36);
  return { company: `E2E Transportes ${stamp}`, fullName: 'Ana Teste', email: `e2e-${stamp}@fleetops.test`, password: `Senha-${stamp}-9x` };
}

/** Steps 2 and 3 of the registration: the company and how it works today. Ends on the plan step. */
export async function fillCompanyAndNeeds(page: Page, company: string): Promise<void> {
  const next = page.locator('form button[type="submit"]');
  await page.locator('#reg-company').fill(company);
  await page.locator('#reg-phone').fill('+258 84 123 4567');
  await page.locator('#reg-trucks').fill('12');
  await next.click();
  await page.getByText('Excel', { exact: true }).click();
  await page.getByText('Controlar o gasóleo', { exact: true }).click();
  await next.click();
}
