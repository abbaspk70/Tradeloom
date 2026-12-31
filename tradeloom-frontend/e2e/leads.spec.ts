import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ChatLeadPageSchema,
  ChatLeadResponseSchema,
  ShopLocationListSchema,
  type ChatLeadListItem,
  type ChatLeadResponse,
  type ShopLocation,
} from '@tradeloom/contracts';
import { fakeApi, TENANT_ID, type FakeRoute, type FakeShop } from './fake-api';

// The Leads screen (docs/design/dashboard-redesign.md → Order, step 4c) against the fake API:
// the filters and the open lead in the address, the lead beside the list, its status and its
// booking, the empty states, and axe in light and dark, Swedish and English, desktop and phone.

const ADMIN: FakeShop = { user: { role: 'TENANT_ADMIN', features: ['chat'] } };
const STAFF: FakeShop = { user: { role: 'USER', features: ['chat'] } };

const CITY = '0b6f3f0e-8a4c-4d5e-9f3a-2c1b0a9d8e7f';
const MALL = '1c7a4a1f-9b5d-4e6f-8a4b-3d2c1b0a9f8e';

const location = (id: string, name: string, position: number): ShopLocation => ({
  id,
  name,
  slug: name.toLowerCase(),
  street: 'Storgatan 1',
  district: null,
  postalCode: '411 01',
  city: 'Göteborg',
  country: 'SE',
  latitude: null,
  longitude: null,
  phone: null,
  email: null,
  openingHours: {},
  isActive: true,
  position,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  tenantId: TENANT_ID,
});
const LOCATIONS = [location(CITY, 'Centrum', 0), location(MALL, 'Köpcentret', 1)];

const lead = (fields: Partial<ChatLeadListItem> & Pick<ChatLeadListItem, 'id' | 'name' | 'question'>): ChatLeadListItem => ({
  email: null,
  phone: null,
  preferredTime: null,
  bookedTime: null,
  bookedAt: null,
  locationId: null,
  reason: 'not_in_facts',
  status: 'new',
  statusChangedAt: null,
  createdAt: '2026-12-30T09:15:00.000Z',
  ...fields,
});

const LEADS: ChatLeadListItem[] = [
  lead({ id: 'lead-1', name: 'Sara Lind', email: 'sara@example.test', phone: '070-123 45 67', question: 'Kan ni byta skärm på en iPhone 13 i dag?', preferredTime: 'Fredag efter 15', reason: 'booking', locationId: CITY }),
  lead({ id: 'lead-2', name: 'Omar Haddad', email: 'omar@example.test', question: 'Vad kostar ett nytt batteri till en Samsung S21?' }),
  lead({ id: 'lead-3', name: 'Elin Ek', phone: '0739876543', question: 'Byte av laddport', status: 'booked', bookedTime: 'Måndag 12 jan kl. 10', bookedAt: '2026-12-29T12:00:00.000Z', locationId: MALL, reason: null }),
];

const MESSAGES = [
  { id: 'm-1', role: 'user', text: 'Kan ni byta skärm på en iPhone 13 i dag?', notAnswered: false, feedback: null, createdAt: '2026-12-30T09:13:00.000Z' },
  { id: 'm-2', role: 'assistant', text: 'Ett skärmbyte på iPhone 13 kostar **1 890 kr**. Vill du boka en tid?', notAnswered: false, feedback: 'up', createdAt: '2026-12-30T09:13:05.000Z' },
];

/** The leads API over a list the tests change: filtered by status and location, a status or booking changes the row */
function leadsApi(options: { leads?: ChatLeadListItem[]; locations?: ShopLocation[] } = {}) {
  const rows = (options.leads ?? LEADS).map((row) => ({ ...row }));
  const queries: URLSearchParams[] = [];
  const one = (id: string): ChatLeadResponse => {
    const row = rows.find((candidate) => candidate.id === id);
    if (!row) throw new Error(`No lead ${id}`);
    return ChatLeadResponseSchema.parse({ ...row, statusChangedByName: row.statusChangedAt ? 'Alva Berg' : null, messages: MESSAGES });
  };
  const routes: Record<string, FakeRoute> = {
    'GET /chat/leads': (_body, url) => {
      queries.push(url.searchParams);
      const status = url.searchParams.get('status');
      const locationId = url.searchParams.get('locationId');
      const data = rows.filter((row) => (!status || row.status === status) && (!locationId || row.locationId === locationId));
      return { body: ChatLeadPageSchema.parse({ data, meta: { total: data.length, page: 1, limit: 25, totalPages: data.length ? 1 : 0 } }) };
    },
    'GET /locations': () => ({ body: ShopLocationListSchema.parse(options.locations ?? LOCATIONS) }),
  };
  for (const row of rows) {
    routes[`GET /chat/leads/${row.id}`] = () => ({ body: one(row.id) });
    routes[`PUT /chat/leads/${row.id}`] = (body) => {
      Object.assign(row, { status: (body as { status: ChatLeadListItem['status'] }).status, statusChangedAt: '2026-12-31T08:00:00.000Z' });
      return { body: one(row.id) };
    };
    routes[`POST /chat/leads/${row.id}/booking`] = (body) => {
      const booking = body as { time: string; locationId?: string };
      Object.assign(row, { status: 'booked', bookedTime: booking.time, bookedAt: '2026-12-31T08:00:00.000Z', locationId: booking.locationId ?? row.locationId });
      return { body: one(row.id) };
    };
  }
  return { routes, queries };
}

async function open(page: Page, path: string, options: { shop?: FakeShop; routes?: Record<string, FakeRoute>; theme?: 'light' | 'dark'; language?: 'sv' | 'en' } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  const api = await fakeApi(page, options.shop ?? ADMIN, options.routes ?? leadsApi().routes);
  await page.emulateMedia({ colorScheme: options.theme ?? 'light' });
  await page.context().addCookies([{ name: 'tl_lang', value: options.language ?? 'sv', url: 'http://127.0.0.1:4010' }]);
  await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  return { problems, api };
}

async function expectNoAxeViolations(page: Page, include = '#main') {
  const { violations } = await new AxeBuilder({ page }).include(include).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

/** The row's (computer) or card's (phone) link to a lead */
const leadLink = (page: Page, name: string) => page.locator('#main').getByRole('link', { name: new RegExp(name) }).filter({ visible: true });
const sheet = (page: Page) => page.getByRole('dialog');

test('the list opens on the new ones; the filter is in the address, and back returns', async ({ page }) => {
  const { routes, queries } = leadsApi();
  const { problems } = await open(page, '/chat/leads', { routes });
  await expect(leadLink(page, 'Sara Lind')).toBeVisible();
  await expect(leadLink(page, 'Elin Ek')).toHaveCount(0);
  expect(queries.at(-1)?.get('status')).toBe('new');

  await page.getByRole('radio', { name: 'Alla' }).click();
  await expect(page).toHaveURL(/\/chat\/leads\?status=all$/);
  await expect(leadLink(page, 'Elin Ek')).toBeVisible();
  expect(queries.at(-1)?.has('status')).toBe(false);

  // Several locations: a filter, sent as the API's locationId
  await page.getByRole('combobox', { name: 'Plats' }).click();
  await page.getByRole('option', { name: 'Köpcentret' }).click();
  await expect(page).toHaveURL(new RegExp(`status=all&locationId=${MALL}$`));
  await expect(leadLink(page, 'Sara Lind')).toHaveCount(0);
  expect(queries.at(-1)?.get('locationId')).toBe(MALL);

  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/chat\/leads$/);
  await expect(page.getByRole('radio', { name: 'Nya' })).toHaveAttribute('aria-checked', 'true');
  expect(problems).toEqual([]);
});

test('a lead opens beside the list from its row and from a link, and closes back to the list', async ({ page }) => {
  const { problems } = await open(page, '/chat/leads?status=all');
  await leadLink(page, 'Sara Lind').click();
  await expect(page).toHaveURL(/status=all&lead=lead-1$/);
  await expect(sheet(page).getByRole('heading', { name: 'Sara Lind' })).toBeVisible();
  await expect(sheet(page).getByRole('link', { name: 'Ring 070-123 45 67' })).toHaveAttribute('href', 'tel:0701234567');
  await expect(sheet(page).getByText('Centrum')).toBeVisible();
  await expect(sheet(page).getByText('Ett skärmbyte på iPhone 13 kostar')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/chat\/leads\?status=all$/);
  await expect(sheet(page)).toHaveCount(0);

  // The lead email's link
  await page.goto('/chat/leads?lead=lead-3');
  await expect(sheet(page).getByRole('heading', { name: 'Elin Ek' })).toBeVisible();
  await expect(sheet(page).getByText('Måndag 12 jan kl. 10')).toBeVisible();
  expect(problems).toEqual([]);
});

test('marking a lead contacted changes it in the sheet and takes it off the new ones', async ({ page }) => {
  const { api } = await open(page, '/chat/leads?lead=lead-2');
  await sheet(page).getByRole('button', { name: 'Markera som kontaktad' }).click();
  await expect(page.getByText('Markerad som kontaktad', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText('Kontaktad', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText('Ändrad', { exact: false })).toBeVisible();
  expect(api.sent.find((call) => call.route === 'PUT /chat/leads/lead-2')?.body).toEqual({ status: 'contacted' });
  await page.keyboard.press('Escape');
  await expect(leadLink(page, 'Omar Haddad')).toHaveCount(0);
});

test('Confirm booking asks for the time and the location, then sends them with the email', async ({ page }) => {
  const { api } = await open(page, '/chat/leads?lead=lead-2');
  await sheet(page).getByRole('button', { name: 'Bekräfta bokning' }).click();
  const time = sheet(page).getByLabel('Bokad tid');
  await expect(time).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Bekräfta och mejla' }).click();
  await expect(time).toHaveAccessibleDescription(/Skriv tiden ni kom överens om/);
  await expect(sheet(page).getByRole('combobox', { name: 'Plats' })).toHaveAccessibleDescription(/Välj vart besökaren kommer/);

  await time.fill('Fredag 9 jan kl. 15');
  await sheet(page).getByRole('combobox', { name: 'Plats' }).click();
  await page.getByRole('option', { name: 'Centrum' }).click();
  await sheet(page).getByLabel(/Meddelande till besökaren/).fill('Ta med laddaren');
  await sheet(page).getByRole('button', { name: 'Bekräfta och mejla' }).click();
  await expect(page.getByText('Bokningen bekräftades. Bekräftelsemejlet är på väg till besökaren.', { exact: true })).toBeVisible();
  await expect(sheet(page).getByText('Bokad', { exact: true })).toBeVisible();
  expect(api.sent.find((call) => call.route === 'POST /chat/leads/lead-2/booking')?.body).toEqual({
    time: 'Fredag 9 jan kl. 15',
    note: 'Ta med laddaren',
    emailVisitor: true,
    locationId: CITY,
  });
});

test('nobody new says so and offers every lead; a filter with nothing offers to clear it', async ({ page }) => {
  const { routes } = leadsApi({ leads: [LEADS[2]], locations: [LOCATIONS[0]] });
  await open(page, '/chat/leads', { routes });
  await expect(page.getByText('Ingen väntar på dig just nu')).toBeVisible();
  // One location: no location filter or column
  await expect(page.getByRole('combobox', { name: 'Plats' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Visa alla förfrågningar' }).click();
  await expect(leadLink(page, 'Elin Ek')).toBeVisible();

  await page.getByRole('radio', { name: 'Avslutade' }).click();
  await expect(page.getByText('Inga förfrågningar med de här filtren')).toBeVisible();
  await page.getByRole('button', { name: 'Rensa filtren' }).click();
  await expect(page).toHaveURL(/\/chat\/leads$/);
});

test('Staff work the leads too', async ({ page }) => {
  await open(page, '/chat/leads?lead=lead-1', { shop: STAFF });
  await expect(sheet(page).getByRole('button', { name: 'Markera som kontaktad' })).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  for (const language of ['sv', 'en'] as const) {
    test(`the list and an open lead pass axe (${theme}, ${language})`, async ({ page }) => {
      const { problems } = await open(page, '/chat/leads?status=all', { theme, language });
      await expect(leadLink(page, 'Elin Ek')).toBeVisible();
      await expect(page.locator('html')).toHaveClass(theme);
      await expectNoAxeViolations(page);
      await leadLink(page, 'Sara Lind').click();
      await expect(sheet(page).getByRole('heading', { name: 'Sara Lind' })).toBeVisible();
      await sheet(page).evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
      await expectNoAxeViolations(page, '[role="dialog"]');
      expect(problems).toEqual([]);
    });
  }
}
