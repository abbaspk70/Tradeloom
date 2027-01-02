import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ChatReplyResponseSchema, DemoLinkPageSchema, OfferedPlanListSchema, SuccessResponseSchema, type DemoLinkPage } from '@tradeloom/contracts';
import { apiErrorBody, fakeApi, type FakeRoute } from './fake-api';

// A demo's page (docs/design/go-to-market.md → M3b) against the fake API: opened from the
// emailed link (the secret after #), the chat in the shop's look, the price after the free
// months, I want this, a link that no longer works; axe in light and dark, Swedish and English.

const SECRET = 'Ab3_dE6-gH9jK2mN5pQ8sT1vW4yZ7bC0eF3hJ6kL9nP';
const page = (fields: Partial<DemoLinkPage> = {}): DemoLinkPage =>
  DemoLinkPageSchema.parse({
    shopName: 'exempelfix.se',
    website: 'https://www.exempelfix.se',
    language: 'sv',
    botName: 'Exempelfix',
    subtitle: 'Svarar direkt',
    greeting: 'Hej! Vad kan jag hjälpa dig med?',
    color: '#0f766e',
    logoUrl: null,
    suggestions: ['Vad kostar skärmbyte?', 'När har ni öppet?'],
    pages: [
      { url: 'https://www.exempelfix.se/', title: 'Exempelfix – mobilreparationer' },
      { url: 'https://www.exempelfix.se/priser', title: null },
      // A long title and a long address must not widen the page on a phone
      { url: 'https://www.exempelfix.se/reparation-av-bärbara-datorer-macbook-pro-air-imac-stockholm-södermalm-skanstull/', title: null },
      { url: 'https://www.exempelfix.se/dataraddning', title: 'Dataräddning – hämta tillbaka filer från hårddiskar, SSD, USB-minnen och minneskort i Stockholm utan extra kostnad' },
    ],
    interestSent: false,
    ...fields,
  });

const PRICED_PLANS = OfferedPlanListSchema.parse([
  { key: 'chat', name: 'Chat', features: ['chat'], monthlyMessages: 1000, chatServices: 200, prices: [{ currency: 'SEK', interval: 'month', amount: 49500 }] },
  { key: 'chat_pro', name: 'Chat Pro', features: ['chat', 'catalog'], monthlyMessages: 3000, chatServices: 200, prices: [{ currency: 'SEK', interval: 'month', amount: 99500 }] },
]);

function linkApi(start: DemoLinkPage = page()): Record<string, FakeRoute> {
  return {
    'GET /plans': () => ({ body: PRICED_PLANS }),
    'POST /demo-link/page': () => ({ body: start }),
    'POST /demo-link/ask': () => ({
      body: ChatReplyResponseSchema.parse({ conversationId: '0b6f0c2a-1d3e-4f5a-8b9c-0d1e2f3a4b5c', reply: 'Ett skärmbyte kostar från **1 495 kr**.', messageId: null, handOff: true, booking: false, limit: null }),
    }),
    'POST /demo-link/interest': () => ({ body: SuccessResponseSchema.parse({ success: true }) }),
  };
}

async function open(browserPage: Page, path: string, options: { theme?: 'light' | 'dark'; language?: 'sv' | 'en'; routes?: Record<string, FakeRoute> } = {}) {
  const problems: string[] = [];
  browserPage.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  browserPage.on('pageerror', (error) => problems.push(error.message));
  const api = await fakeApi(browserPage, null, options.routes ?? linkApi());
  await browserPage.emulateMedia({ colorScheme: options.theme ?? 'light' });
  await browserPage.context().addCookies([{ name: 'tl_lang', value: options.language ?? 'sv', url: 'http://127.0.0.1:4010' }]);
  await browserPage.goto(path);
  await expect(browserPage.locator('h1')).toBeVisible();
  return { problems, sent: api.sent };
}

async function expectNoAxeViolations(browserPage: Page) {
  const { violations } = await new AxeBuilder({ page: browserPage }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('the link opens the shop’s bot, which answers and notes the contact form', async ({ page: browserPage }) => {
  const { problems, sent } = await open(browserPage, `/prova#${SECRET}`);
  await expect(browserPage.getByRole('heading', { level: 1, name: 'En chattassistent för exempelfix.se' })).toBeVisible();
  await expect(browserPage.getByText('Hej! Vad kan jag hjälpa dig med?')).toBeVisible();
  expect(sent.find((call) => call.route === 'POST /demo-link/page')?.body).toEqual({ secret: SECRET });
  await browserPage.getByRole('button', { name: 'Vad kostar skärmbyte?' }).click();
  await expect(browserPage.getByText('Ett skärmbyte kostar från')).toBeVisible();
  await expect(browserPage.getByText(/Här visar chatten på din webbplats ett kontaktformulär/)).toBeVisible();
  expect(sent.find((call) => call.route === 'POST /demo-link/ask')?.body).toEqual({ secret: SECRET, message: 'Vad kostar skärmbyte?', conversationId: null });
  // The suggestions go once a conversation has started
  await expect(browserPage.getByRole('button', { name: 'När har ni öppet?' })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('the page shows what the bot read and the price after three free months', async ({ page: browserPage }) => {
  const { problems } = await open(browserPage, `/prova#${SECRET}`);
  await expect(browserPage.getByText('Den har lärt sig från 4 sidor på din webbplats.', { exact: false })).toBeVisible();
  await expect(browserPage.getByRole('link', { name: 'Exempelfix – mobilreparationer' })).toHaveAttribute('href', 'https://www.exempelfix.se/');
  await expect(browserPage.getByRole('link', { name: '/priser' })).toBeVisible();
  await expect(browserPage.getByText(/i 3 månader utan kostnad\. Sedan från 495 kr i månaden \(Chat\)/)).toBeVisible();
  expect(problems).toEqual([]);
});

test('I want this checks the fields, sends the request and says it is sent', async ({ page: browserPage }) => {
  const { problems, sent } = await open(browserPage, `/prova#${SECRET}`);
  await browserPage.getByRole('button', { name: 'Jag vill ha det här' }).click();
  const dialog = browserPage.getByRole('dialog', { name: 'Jag vill ha det här' });
  await dialog.getByRole('button', { name: 'Skicka' }).click();
  await expect(dialog.getByLabel('Mejl')).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Ditt namn').fill('Anna Svensson');
  await dialog.getByLabel('Mejl').fill('anna@example.test');
  await dialog.getByRole('button', { name: 'Skicka' }).click();
  await expect(browserPage.getByText('Din förfrågan är skickad: vi hör av oss.')).toBeVisible();
  await expect(dialog).toHaveCount(0);
  expect(sent.find((call) => call.route === 'POST /demo-link/interest')?.body).toEqual({ secret: SECRET, name: 'Anna Svensson', email: 'anna@example.test', phone: null, message: null });
  expect(sent.filter((call) => call.route === 'POST /demo-link/page')).toHaveLength(1);
  expect(problems).toEqual([]);
});

test('a link that no longer works says so, and an address without the secret asks for the whole link', async ({ page: browserPage }) => {
  const routes = { ...linkApi(), 'POST /demo-link/page': () => ({ status: 404, body: apiErrorBody(404, 'demoLinkNotFound', 'This demo link no longer works') }) };
  const { problems } = await open(browserPage, `/prova#${SECRET}`, { routes });
  await expect(browserPage.getByRole('heading', { level: 1, name: 'Länken fungerar inte längre' })).toBeVisible();
  await browserPage.goto('/prova');
  await expect(browserPage.getByRole('heading', { level: 1, name: 'Sidan behöver hela länken från mejlet' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('the page fits a phone', async ({ page: browserPage }) => {
  await browserPage.setViewportSize({ width: 375, height: 800 });
  const { problems } = await open(browserPage, `/prova#${SECRET}`);
  await expect(browserPage.getByText('Hej! Vad kan jag hjälpa dig med?')).toBeVisible();
  const overflow = await browserPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(problems).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  for (const language of ['sv', 'en'] as const) {
    test(`the demo page passes axe (${theme}, ${language})`, async ({ page: browserPage }) => {
      const { problems } = await open(browserPage, `/prova#${SECRET}`, { theme, language });
      await expect(browserPage.locator('html')).toHaveClass(theme);
      await expect(browserPage.getByRole('log')).toBeVisible();
      await expectNoAxeViolations(browserPage);
      await browserPage.getByRole('button', { name: language === 'sv' ? 'Jag vill ha det här' : 'I want this' }).click();
      const dialog = browserPage.getByRole('dialog');
      await expect(dialog).toBeVisible();
      // Measure contrast after the opening animation, not halfway through its fade
      await dialog.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
      await expectNoAxeViolations(browserPage);
      expect(problems).toEqual([]);
    });
  }
}
