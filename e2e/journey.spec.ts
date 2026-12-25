import { Page, expect, test } from '@playwright/test';
import { expireCompany, fillCompanyAndNeeds, newAccount } from './support';

/*
 * One journey on one page, in order: a new user registers a company, loads the demo scenario
 * from the settings, walks every module, records data, and finally the company expires and becomes
 * read-only. Texts are the pt-MZ ones (the default language).
 */
test.describe.configure({ mode: 'serial' });

const account = newAccount();
const PLATE = 'ZZZ-901-MC';
const LOAD_ERROR = 'Não foi possível carregar os dados';

const MODULES = [
  '/dashboard',
  '/vehicles',
  '/drivers',
  '/trailers',
  '/trips',
  '/dispatch',
  '/customers',
  '/fuel',
  '/expenses',
  '/maintenance',
  '/profitability',
  '/reports',
  '/documents',
  '/notifications',
  '/users',
  '/audit',
  '/settings',
];

let page: Page;
const pageErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message));
});

test.afterAll(async () => {
  await page.close();
});

test('registers a company accepting the terms', async () => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Registar empresa' }).click();
  await page.locator('#reg-name').fill(account.fullName);
  await page.locator('#reg-email').fill(account.email);
  await page.locator('#reg-password').fill(account.password);

  // Without accepting the terms the account is not created.
  await page.locator('form button[type="submit"]').click();
  await expect(page.getByText('é necessário aceitar os termos')).toBeVisible();
  await page.locator('#reg-accept').check();
  await page.locator('form button[type="submit"]').click();

  await fillCompanyAndNeeds(page, account.company);
  await page.getByText('Teste grátis', { exact: true }).click();
  await page.locator('form button[type="submit"]').click();
  await page.locator('form button[type="submit"]').click();

  await page.waitForURL('**/dashboard', { timeout: 60_000 });
  // A new company is on trial: nothing is read-only.
  await expect(page.locator('.subscription-banner--danger')).toHaveCount(0);
});

test('loads the demo scenario into the empty company', async () => {
  await page.goto('/settings?tab=data');
  await page.getByRole('button', { name: 'Carregar dados de demonstração' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Carregar dados de demonstração' }).click();
  await expect(page.locator('.toast__message', { hasText: 'Dados de demonstração carregados' })).toBeVisible({ timeout: 60_000 });
  await page.goto('/dashboard');
  await expect(page.locator('#fleet-map-title')).toBeVisible();
});

test('opens every module without errors', async () => {
  for (const path of MODULES) {
    await page.goto(path);
    await expect(page.locator('#main-content h1').first(), path).toBeVisible();
    await expect(page.getByText(LOAD_ERROR), path).toHaveCount(0);
  }
  expect(pageErrors).toEqual([]);
});

test('the legal pages are public', async ({ browser }) => {
  const visitor = await browser.newPage();
  await visitor.goto('/terms');
  await expect(visitor.getByRole('heading', { level: 1, name: 'Termos de utilização' })).toBeVisible();
  await visitor.goto('/privacy');
  await expect(visitor.getByRole('heading', { level: 1, name: 'Política de privacidade' })).toBeVisible();
  await visitor.close();
});

test('registers a vehicle', async () => {
  await page.goto('/vehicles');
  await page.getByRole('button', { name: 'Nova viatura' }).first().click();
  await page.locator('#v-plate').fill(PLATE);
  await page.locator('#v-fleet').fill('E2E-01');
  await page.locator('#v-make').fill('Volvo');
  await page.locator('#v-model').fill('FH 440');
  await page.locator('app-vehicle-form button[type="submit"]').click();
  await expect(page.locator('.toast__message', { hasText: PLATE })).toBeVisible();
});

test('adds an exchange rate for the company', async () => {
  await page.goto('/settings?tab=rates');
  await page.locator('#rate-value').fill('64.25');
  await page.locator('app-exchange-rates-panel button[type="submit"]').click();
  await expect(page.locator('.toast__message', { hasText: 'registada' })).toBeVisible();
});

test('the audit trail shows what was done', async () => {
  await page.goto('/audit');
  await expect(page.getByText(PLATE).first()).toBeVisible();
});

test('an expired company is read-only', async () => {
  await expireCompany(account.company);
  await page.goto('/vehicles');
  await expect(page.locator('.subscription-banner--danger')).toBeVisible();
  // The data is still there, but nothing can be added.
  await expect(page.getByText(PLATE).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nova viatura' })).toHaveCount(0);

  await page.goto('/settings?tab=subscription');
  await expect(page.locator('app-subscription-panel').getByText('Expirada')).toBeVisible();
});
