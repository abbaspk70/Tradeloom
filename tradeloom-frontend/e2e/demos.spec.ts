import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ChatReplyResponseSchema,
  ChatSimpleServiceImportResultSchema,
  ChatSimpleServiceListResponseSchema,
  ChatWebPageListResponseSchema,
  CreatedDemoSchema,
  DemoLinkMadeSchema,
  DemoLinkStateSchema,
  DemoListSchema,
  DemoSchema,
  SuccessResponseSchema,
  type ChatWebPageResponse,
  type Demo,
} from '@tradeloom/contracts';
import { fakeApi, type FakeRoute, type FakeShop } from './fake-api';

// The owner area's Demos (docs/design/go-to-market.md → M3) against the fake API: the list, New
// demo reading the site and opening it, the demo's pages and Try it, Hand over and Delete, and
// axe in light and dark.

const OPERATOR: FakeShop = { user: { role: 'SUPER_ADMIN', features: ['chat'] } };
const DEMO_ID = '4f6f8f3e-8a0b-4c9e-9a51-6f1d2b3c4d5e';

const demo = (fields: Partial<Demo> = {}): Demo =>
  DemoSchema.parse({
    tenantId: DEMO_ID,
    name: 'exempelfix.se',
    website: 'https://www.exempelfix.se',
    createdAt: '2026-12-30T10:00:00.000Z',
    demoUntil: '2099-01-29T10:00:00.000Z',
    handOver: null,
    ...fields,
  });

const PAGES: ChatWebPageResponse[] = ChatWebPageListResponseSchema.parse([
  {
    id: 'page-1',
    url: 'https://www.exempelfix.se/',
    title: 'Exempelfix – mobilreparationer',
    included: true,
    status: 'read',
    error: null,
    readAt: '2026-12-30T10:01:00.000Z',
    createdAt: '2026-12-30T10:00:00.000Z',
    updatedAt: '2026-12-30T10:01:00.000Z',
    parts: 4,
  },
  {
    id: 'page-2',
    url: 'https://www.exempelfix.se/priser',
    title: null,
    included: true,
    status: 'failed',
    error: 'The page answered 404',
    readAt: null,
    createdAt: '2026-12-30T10:00:00.000Z',
    updatedAt: '2026-12-30T10:01:00.000Z',
    parts: 0,
  },
  {
    id: 'page-3',
    url: 'https://www.exempelfix.se/chromebook-reparation-stockholm-vi-fixar-alla-problem/',
    title: 'Chromebook Reparation Stockholm – Vi Fixar Alla Problem med skärm, batteri och tangentbord',
    included: true,
    status: 'read',
    error: null,
    readAt: '2026-12-30T10:01:00.000Z',
    createdAt: '2026-12-30T10:00:00.000Z',
    updatedAt: '2026-12-30T10:01:00.000Z',
    parts: 2,
  },
]);

const LINK_SECRET = 'Ab3_dE6-gH9jK2mN5pQ8sT1vW4yZ7bC0eF3hJ6kL9nP';

function demosApi(start: Demo[] = [demo()]) {
  let demos = start.map((row) => ({ ...row }));
  let link: { createdAt: string; firstOpenedAt: string | null; lastOpenedAt: string | null } | null = null;
  let suggestions: string[] = [];
  let services: { id: string; name: string; category: string | null; price: number | null; priceIsFrom: boolean; priceTo: number | null; duration: string | null; description: string | null; link: string | null; bookingLink: string | null; createdAt: string; updatedAt: string }[] = [];
  const linkState = () =>
    DemoLinkStateSchema.parse({
      link,
      suggestions,
      interests: [{ id: '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', name: 'Anna Svensson', email: 'anna@example.test', phone: '070-123 45 67', message: 'Ring mig gärna', createdAt: '2026-12-31T09:00:00.000Z' }],
      asked: [{ conversationId: '0b6f0c2a-1d3e-4f5a-8b9c-0d1e2f3a4b5c', text: 'Vad kostar skärmbyte?', createdAt: '2026-12-31T08:55:00.000Z' }],
    });
  const routes: Record<string, FakeRoute> = {
    [`GET /owner/demos/${DEMO_ID}/link`]: () => ({ body: linkState() }),
    [`POST /owner/demos/${DEMO_ID}/link`]: () => {
      link = { createdAt: '2026-12-31T10:00:00.000Z', firstOpenedAt: null, lastOpenedAt: null };
      return { body: DemoLinkMadeSchema.parse({ secret: LINK_SECRET }) };
    },
    [`DELETE /owner/demos/${DEMO_ID}/link`]: () => {
      link = null;
      return { body: SuccessResponseSchema.parse({ success: true }) };
    },
    [`PUT /owner/demos/${DEMO_ID}/suggestions`]: (body) => {
      suggestions = (body as { suggestions: string[] }).suggestions;
      return { body: SuccessResponseSchema.parse({ success: true }) };
    },
    'GET /owner/demos': () => ({ body: DemoListSchema.parse(demos) }),
    'POST /owner/demos': (body) => {
      const { website } = body as { website: string };
      const made = demo({ name: new URL(website).hostname, website: new URL(website).origin });
      demos = [made, ...demos.filter((row) => row.tenantId !== made.tenantId)];
      return { body: CreatedDemoSchema.parse({ demo: made, site: { added: 12, fromSitemap: true, store: 'shopify' } }) };
    },
    [`GET /owner/demos/${DEMO_ID}/pages`]: () => ({ body: PAGES }),
    [`POST /owner/demos/${DEMO_ID}/read-site`]: () => ({ body: { added: 0, fromSitemap: true, store: null } }),
    [`POST /owner/demos/${DEMO_ID}/try`]: () => ({ body: ChatReplyResponseSchema.parse({ conversationId: '0b6f0c2a-1d3e-4f5a-8b9c-0d1e2f3a4b5c', reply: 'Ett nytt skärmbyte kostar från 1 495 kr.', messageId: null, handOff: false, booking: false, limit: null }) }),
    [`POST /owner/demos/${DEMO_ID}/hand-over`]: (body) => {
      const { email } = body as { email: string };
      demos = demos.map((row) => ({ ...row, handOver: { email, expiresAt: '2099-01-06T10:00:00.000Z' } }));
      return { body: demos[0] };
    },
    [`GET /owner/demos/${DEMO_ID}/services`]: () => ({ body: ChatSimpleServiceListResponseSchema.parse(services) }),
    [`POST /owner/demos/${DEMO_ID}/services/import`]: (body) => {
      const { rows, dryRun } = body as { rows: { name: string; price?: number | null }[]; dryRun: boolean };
      if (!dryRun) {
        services = rows.map((row, index) => ({ id: `service-${index}`, name: row.name, category: null, price: row.price ?? null, priceIsFrom: false, priceTo: null, duration: null, description: null, link: null, bookingLink: null, createdAt: '2026-12-31T10:00:00.000Z', updatedAt: '2026-12-31T10:00:00.000Z' }));
      }
      return {
        body: ChatSimpleServiceImportResultSchema.parse({ dryRun, created: rows.length, updated: 0, unchanged: 0, removed: 0, rows: rows.map((row) => ({ name: row.name, action: 'create' })) }),
      };
    },
    [`POST /owner/demos/${DEMO_ID}/extend`]: () => {
      demos = demos.map((row) => ({ ...row, demoUntil: '2099-03-01T10:00:00.000Z' }));
      return { body: demos[0] };
    },
    [`DELETE /owner/demos/${DEMO_ID}`]: () => {
      demos = [];
      return { body: SuccessResponseSchema.parse({ success: true }) };
    },
  };
  return routes;
}

async function open(page: Page, path: string, options: { theme?: 'light' | 'dark'; routes?: Record<string, FakeRoute> } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error' || message.text().startsWith('Failed to load resource')) return;
    problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  const api = await fakeApi(page, OPERATOR, { ...demosApi(), ...options.routes });
  await page.emulateMedia({ colorScheme: options.theme ?? 'light' });
  await page.context().addCookies([{ name: 'tl_lang', value: 'en', url: 'http://127.0.0.1:4010' }]);
  await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  return { problems, sent: api.sent };
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include('#main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('Demos lists each demo with its state and opens it', async ({ page }) => {
  const { problems } = await open(page, '/owner/demos');
  await expect(page.getByRole('heading', { level: 1, name: 'Demos' })).toBeVisible();
  const row = page.getByRole('row', { name: /exempelfix\.se/ });
  await expect(row.getByText(/Deleted in \d+ days/)).toBeVisible();
  await row.getByRole('link', { name: 'exempelfix.se' }).click();
  await expect(page).toHaveURL(new RegExp(`/owner/demos/${DEMO_ID}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'exempelfix.se' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('New demo checks the address, makes the demo and opens it', async ({ page }) => {
  const { problems, sent } = await open(page, '/owner/demos', { routes: demosApi([]) });
  await expect(page.getByText('No demos yet')).toBeVisible();
  await page.getByRole('button', { name: 'New demo' }).click();
  const dialog = page.getByRole('dialog', { name: 'New demo' });
  await dialog.getByLabel('Website').fill('http://www.exempelfix.se');
  await dialog.getByRole('button', { name: 'Make demo' }).click();
  await expect(dialog.getByLabel('Website')).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Website').fill('https://www.exempelfix.se');
  await dialog.getByRole('button', { name: 'Make demo' }).click();
  await expect(page.getByText('Demo made: reading 12 pages from the sitemap; it searches the Shopify store’s products live').first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/owner/demos/${DEMO_ID}$`));
  expect(sent.find((call) => call.route === 'POST /owner/demos')?.body).toEqual({ website: 'https://www.exempelfix.se', name: null });
  expect(problems).toEqual([]);
});

test('A demo shows what its bot read and answers in Try it', async ({ page }) => {
  const { problems, sent } = await open(page, `/owner/demos/${DEMO_ID}`);
  await expect(page.getByText('Exempelfix – mobilreparationer')).toBeVisible();
  await expect(page.getByText('Read: 4 parts')).toBeVisible();
  await expect(page.getByText('Not read: The page answered 404')).toBeVisible();
  await page.getByRole('textbox', { name: 'Message' }).fill('Vad kostar en ny skärm?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('Ett nytt skärmbyte kostar från 1 495 kr.')).toBeVisible();
  expect(sent.find((call) => call.route === `POST /owner/demos/${DEMO_ID}/try`)?.body).toEqual({ message: 'Vad kostar en ny skärm?', conversationId: null });
  await page.getByRole('button', { name: 'Read the site again' }).click();
  await expect(page.getByText('No new pages').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('A demo fits the screen: a long page title is cut, not the page widened', async ({ page }) => {
  const { problems } = await open(page, `/owner/demos/${DEMO_ID}`);
  await expect(page.getByText('Read: 2 parts')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(problems).toEqual([]);
});

test('Demo link makes a link shown once, saves the questions and lists the requests', async ({ page }) => {
  const { problems, sent } = await open(page, `/owner/demos/${DEMO_ID}`);
  await expect(page.getByText('No link yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'anna@example.test' })).toHaveAttribute('href', 'mailto:anna@example.test');
  await expect(page.getByText('Vad kostar skärmbyte?')).toBeVisible();
  await page.getByRole('button', { name: 'Make link' }).click();
  await expect(page.getByLabel('The link (shown only now)')).toHaveValue(`http://127.0.0.1:4010/prova#${LINK_SECRET}`);
  await page.getByLabel('Question 1').fill('När har ni öppet?');
  await page.getByRole('button', { name: 'Save questions' }).click();
  await expect(page.getByText('Questions saved').first()).toBeVisible();
  expect(sent.find((call) => call.route === `PUT /owner/demos/${DEMO_ID}/suggestions`)?.body).toEqual({ suggestions: ['När har ni öppet?'] });
  await page.getByRole('button', { name: 'Switch off' }).click();
  await page.getByRole('alertdialog', { name: 'Switch the link off?' }).getByRole('button', { name: 'Switch off' }).click();
  await expect(page.getByText('No link yet.')).toBeVisible();
  expect(problems).toEqual([]);
});

test('Hand over invites the owner with an offered plan', async ({ page }) => {
  const { problems, sent } = await open(page, `/owner/demos/${DEMO_ID}`);
  await page.getByRole('button', { name: 'Hand over' }).click();
  const dialog = page.getByRole('dialog', { name: 'Hand over exempelfix.se' });
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(dialog.getByLabel('Owner’s email')).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Owner’s email').fill('anna@example.test');
  await dialog.getByLabel('First name').fill('Anna');
  await dialog.getByLabel('Last name').fill('Svensson');
  await dialog.getByRole('combobox', { name: 'Plan' }).click();
  await page.getByRole('option', { name: 'Chat Pro' }).click();
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText('Invitation sent to anna@example.test').first()).toBeVisible();
  await expect(page.getByText('Handed over: waiting for anna@example.test')).toBeVisible();
  expect(sent.find((call) => call.route === `POST /owner/demos/${DEMO_ID}/hand-over`)?.body).toEqual({
    email: 'anna@example.test',
    firstName: 'Anna',
    lastName: 'Svensson',
    plan: 'chat_pro',
  });
  expect(problems).toEqual([]);
});

test('Prices imports a CSV file as the demo’s own services, after the dry run', async ({ page }) => {
  const { problems, sent } = await open(page, `/owner/demos/${DEMO_ID}`);
  await expect(page.getByText('No prices imported')).toBeVisible();
  await page.getByRole('button', { name: 'Import CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import services from a CSV file' });
  await dialog.getByLabel('CSV file').setInputFiles({ name: 'priser.csv', mimeType: 'text/csv', buffer: Buffer.from('Tjänst;Pris\niPhone 15 Skärmbyte;2490\niPhone 15 Batteribyte;899\n') });
  await expect(dialog.getByText('2 new, 0 changed, 0 without changes')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 2 services' }).click();
  await expect(dialog).toHaveCount(0);
  const prices = page.getByRole('table', { name: 'Prices, 2 services' });
  await expect(prices.getByRole('row', { name: /iPhone 15 Skärmbyte/ })).toContainText('2,490');
  const imports = sent.filter((call) => call.route === `POST /owner/demos/${DEMO_ID}/services/import`).map((call) => (call.body as { dryRun: boolean }).dryRun);
  expect(imports).toEqual([true, false]);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('Keep 30 days from today keeps the demo longer', async ({ page }) => {
  const { problems, sent } = await open(page, `/owner/demos/${DEMO_ID}`);
  await page.getByRole('button', { name: 'Keep 30 days from today' }).click();
  await expect(page.getByText('Kept until 1 Mar 2099').first()).toBeVisible();
  expect(sent.filter((call) => call.route === `POST /owner/demos/${DEMO_ID}/extend`)).toHaveLength(1);
  expect(problems).toEqual([]);
});

test('Delete asks first, then goes back to the list', async ({ page }) => {
  const { problems } = await open(page, `/owner/demos/${DEMO_ID}`);
  await page.getByRole('button', { name: 'Delete demo' }).click();
  const question = page.getByRole('alertdialog', { name: 'Delete exempelfix.se?' });
  await question.getByRole('button', { name: 'Delete demo' }).click();
  await expect(page).toHaveURL(/\/owner\/demos$/);
  await expect(page.getByText('No demos yet')).toBeVisible();
  expect(problems).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`Demos passes axe, ${theme}`, async ({ page }) => {
    const { problems } = await open(page, '/owner/demos', { theme });
    await expect(page.getByRole('row', { name: /exempelfix\.se/ })).toBeVisible();
    await expectNoAxeViolations(page);
    expect(problems).toEqual([]);
  });

  test(`A demo passes axe, ${theme}`, async ({ page }) => {
    const { problems } = await open(page, `/owner/demos/${DEMO_ID}`, { theme });
    await expect(page.getByText('Read: 4 parts')).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Hand over' }).click();
    await expect(page.getByRole('dialog').getByLabel('Owner’s email')).toBeVisible();
    await expectNoAxeViolations(page);
    expect(problems).toEqual([]);
  });
}
