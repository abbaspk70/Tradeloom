import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fakeApi, type FakeShop } from './fake-api';

// The dashboard's frame (docs/design/dashboard-redesign.md → Order, step 3) against the fake
// API: the menu by use, the locked items an admin sees, the counts, the phone's bottom bar and
// the browser's error reports. The screens inside the frame are not moved yet, so axe checks
// the frame's own parts (and the locked screen, which is new).

const CHAT_ADMIN: FakeShop = { user: { role: 'TENANT_ADMIN', features: ['chat'] }, newLeads: 3 };
const CHAT_STAFF: FakeShop = { user: { role: 'USER', features: ['chat'] }, newLeads: 3 };

async function open(page: Page, shop: FakeShop, path: string, language: 'sv' | 'en' = 'sv') {
  const problems: string[] = [];
  page.on('console', (message) => {
    // The fake API answers 404 to what a test does not name (an old screen's own reads)
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  const api = await fakeApi(page, shop);
  await page.context().addCookies([{ name: 'tl_lang', value: language, url: 'http://127.0.0.1:4010' }]);
  await page.goto(path);
  await expect(page.locator('#main')).toBeVisible();
  return { problems, api };
}

async function expectNoAxeViolations(page: Page, ...include: string[]) {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  for (const selector of include) builder = builder.include(selector);
  const { violations } = await builder.analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

/** The menu: the sidebar on a computer, Mer's sheet on a phone */
async function openMenu(page: Page, isMobile: boolean) {
  if (!isMobile) return page.getByRole('complementary');
  await page.getByRole('button', { name: 'Mer' }).click();
  const sheet = page.getByRole('dialog', { name: 'Meny' });
  await expect(sheet).toBeVisible();
  await sheet.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
  return sheet;
}

test('a chat-only admin on a locked screen sees what it is and which plan has it', async ({ page, isMobile }) => {
  const { problems } = await open(page, CHAT_ADMIN, '/services');
  const main = page.locator('#main');
  await expect(main.getByRole('heading', { level: 1, name: 'Tjänster, objekt och sidor ingår inte i ditt paket' })).toBeVisible();
  await expect(main.getByText('Det ingår i Chat Pro.')).toBeVisible();
  await expect(main.getByRole('link', { name: 'Byt paket' })).toHaveAttribute('href', '/settings?tab=billing');
  await expectNoAxeViolations(page, '#main', isMobile ? 'nav[aria-label="Meny"]' : 'aside');
  expect(problems).toEqual([]);
});

test('the menu groups by use, shows the new leads and the locked parts', async ({ page, isMobile }) => {
  await open(page, CHAT_ADMIN, '/dashboard');
  const menu = await openMenu(page, isMobile);
  const nav = menu.getByRole('navigation', { name: 'Huvudmeny' });
  await expect(nav.getByRole('heading', { name: 'Det boten och butiken kan' })).toBeVisible();
  await expect(nav.getByRole('link', { name: /^Förfrågningar/ })).toHaveAccessibleName('Förfrågningar 3 nya');
  await expect(nav.getByRole('link', { name: /Tjänster, objekt och sidor/ })).toContainText('Ingår i Chat Pro');
  await expect(menu.getByText('Mobilfixarna')).toBeVisible();
  await expectNoAxeViolations(page, isMobile ? '[role="dialog"]' : 'aside');
});

test('Staff see only their screens and no plan offers', async ({ page, isMobile }) => {
  await open(page, CHAT_STAFF, '/dashboard');
  const menu = await openMenu(page, isMobile);
  const links = menu.getByRole('navigation', { name: 'Huvudmeny' }).getByRole('link');
  await expect(links).toHaveText(['Översikt', /^Förfrågningar/]);
  await expect(menu.getByText('Ingår i')).toHaveCount(0);
});

test('Staff on a locked screen read only that it is not in the package', async ({ page }) => {
  await open(page, CHAT_STAFF, '/services');
  await expect(page.locator('#main').getByText('Den här delen av')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Byt paket' })).toHaveCount(0);
});

test('the phone has a bottom bar with three items and Mer', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the bottom bar is the phone’s');
  await open(page, CHAT_ADMIN, '/dashboard');
  const bar = page.getByRole('navigation', { name: 'Meny' });
  await expect(bar.getByRole('listitem')).toHaveCount(4);
  await expect(bar.getByRole('link', { name: 'Översikt' })).toHaveAttribute('aria-current', 'page');
  await expect(bar.getByRole('button', { name: 'Mer' })).toBeVisible();
  await expectNoAxeViolations(page, 'nav[aria-label="Meny"]', 'header');
});

test('the menu is in English for an English reader', async ({ page, isMobile }) => {
  await open(page, CHAT_ADMIN, '/services', 'en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#main').getByRole('heading', { level: 1 })).not.toContainText('ingår');
  if (!isMobile) await expect(page.getByRole('complementary').getByRole('link', { name: 'Dashboard' })).toBeVisible();
});

test('a broken script is reported once, without the address’s query or an email', async ({ page }) => {
  const { api } = await open(page, CHAT_ADMIN, '/dashboard');
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('Failed for person@example.test at https://shop.example/?token=secret');
    });
  });
  await expect.poll(() => api.reports.length).toBe(1);
  const [report] = api.reports as { kind: string; message: string; path: string }[];
  expect(report.kind).toBe('error');
  expect(report.path).toBe('/dashboard');
  expect(report.message).not.toContain('person@example.test');
  expect(report.message).not.toContain('secret');
});
