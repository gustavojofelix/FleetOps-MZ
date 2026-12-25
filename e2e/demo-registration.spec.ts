import { expect, test } from '@playwright/test';
import { adminClient, fillCompanyAndNeeds, newAccount } from './support';

/* What a visitor does before being a customer: the demo without an account, then the registration. */

test('explores the demo without an account and changes role', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: /Explorar a demonstração/ }).click();
  await page.getByRole('button', { name: 'Entrar na demonstração' }).click();
  await page.waitForURL('**/dashboard', { timeout: 60_000 });

  // The owner adds vehicles; somebody who only reads does not.
  await page.goto('/vehicles');
  await expect(page.getByRole('button', { name: 'Nova viatura' }).first()).toBeVisible();
  const role = page.locator('app-demo-banner select');
  await role.selectOption('viewer');
  await expect(page.getByRole('button', { name: 'Nova viatura' })).toHaveCount(0);
  await page.goto('/vehicles');
  await expect(role).toHaveValue('viewer');
  await expect(page.locator('#main-content tbody tr').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nova viatura' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Registar a minha empresa' }).click();
  await page.waitForURL('**/register');
  await expect(page.locator('#reg-email')).toBeVisible();
});

test('registers a company and applies for the pilot', async ({ page }) => {
  const account = newAccount();
  await page.goto('/register');
  await page.locator('#reg-name').fill(account.fullName);
  await page.locator('#reg-email').fill(account.email);
  await page.locator('#reg-password').fill(account.password);
  await page.locator('#reg-accept').check();
  await page.locator('form button[type="submit"]').click();
  await fillCompanyAndNeeds(page, account.company);
  await page.getByText('Piloto de 90 dias', { exact: true }).click();
  await page.locator('form button[type="submit"]').click();
  await page.getByText('e-Mola', { exact: true }).click();
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByRole('heading', { name: 'Candidatura recebida' })).toBeVisible({ timeout: 30_000 });

  const { data, error } = await adminClient()
    .from('company_registrations')
    .select('offer, truck_count, payment_method, application_status, organizations!inner(display_name)')
    .eq('organizations.display_name', account.company)
    .single();
  expect(error).toBeNull();
  expect(data).toMatchObject({ offer: 'pilot', truck_count: 12, payment_method: 'emola', application_status: 'pending' });

  await page.getByRole('link', { name: 'Abrir o painel' }).click();
  await page.waitForURL('**/dashboard');
  await expect(page.locator('app-demo-banner .demo-banner')).toHaveCount(0);
});

test('explains how to recover the password while there is no e-mail', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Esqueceu-se da palavra-passe?' }).click();
  await expect(page.getByText('A recuperação por e-mail ainda não está disponível')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pedir ajuda no WhatsApp' })).toHaveAttribute('href', /wa\.me/);
});
