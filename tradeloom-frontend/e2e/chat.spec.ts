import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ChatKeyListResponseSchema,
  ChatKeyResponseSchema,
  ChatReplyResponseSchema,
  ChatSettingsResponseSchema,
  ChatStatisticsResponseSchema,
  ChatUsageResponseSchema,
  type ChatKeyResponse,
  type ChatSettingsResponse,
} from '@tradeloom/contracts';
import { CHAT_SETTINGS, chatMonth } from './chat-fixtures';
import { apiErrorBody, fakeApi, type FakeRoute, type FakeShop } from './fake-api';

// The Chatbot screen (docs/design/dashboard-redesign.md → Order, step 4e) against the fake API:
// the tabs in the address, Settings saved through the contract's checks, the line to paste and
// the keys, Try it and Usage, and axe in Swedish and English, desktop and phone.

const ADMIN: FakeShop = { user: { role: 'TENANT_ADMIN', features: ['chat'] } };

const KEY = (id: string, key: string, revokedAt: string | null = null): ChatKeyResponse => ({ id, key, revokedAt, createdAt: '2026-12-01T10:00:00.000Z' });

/** The chat's API over settings and keys the tests change */
function chatApi(options: { keys?: ChatKeyResponse[]; settings?: ChatSettingsResponse } = {}) {
  let settings = { ...(options.settings ?? CHAT_SETTINGS) };
  let keys = [...(options.keys ?? [KEY('key-1', 'ck_live_first')])];
  const saved: unknown[] = [];
  const tried: unknown[] = [];
  const routes: Record<string, FakeRoute> = {
    'GET /chat/settings': () => ({ body: ChatSettingsResponseSchema.parse(settings) }),
    'PUT /chat/settings': (body) => {
      saved.push(body);
      settings = ChatSettingsResponseSchema.parse({ ...settings, ...(body as object) });
      return { body: settings };
    },
    'PUT /chat/settings/look': (body) => {
      saved.push({ look: body });
      settings = ChatSettingsResponseSchema.parse({ ...settings, ...(body as object) });
      return { body: settings };
    },
    'GET /chat/usage': () => ({ body: ChatUsageResponseSchema.parse({ month: '2026-12', messages: 850, allowance: 1000 }) }),
    'GET /chat/statistics': () => ({
      body: ChatStatisticsResponseSchema.parse({ allowance: 1000, months: [chatMonth('2026-12', { answered: 850, conversations: 120, leads: 9 }), chatMonth('2026-11', { answered: 400 })] }),
    }),
    'GET /chat/keys': () => ({ body: ChatKeyListResponseSchema.parse(keys) }),
    'POST /chat/keys': () => {
      const made = KEY(`key-${keys.length + 1}`, `ck_live_${keys.length + 1}`);
      keys = [made, ...keys];
      return { body: ChatKeyResponseSchema.parse(made) };
    },
    'POST /chat/try': (body) => {
      tried.push(body);
      const message = (body as { message: string }).message;
      if (message === 'fel') return { status: 503, body: apiErrorBody(503, 'unknown', 'The answer service is busy') };
      return {
        body: ChatReplyResponseSchema.parse({
          conversationId: '7b0d4b9e-2f6c-4d7a-9b1e-3c5f8a2d6e10',
          reply: 'Ett skärmbyte kostar **1 890 kr**.',
          messageId: null,
          handOff: message.includes('människa'),
          booking: false,
          limit: null,
        }),
      };
    },
  };
  for (const key of keys) {
    routes[`POST /chat/keys/${key.id}/revoke`] = () => {
      keys = keys.map((candidate) => (candidate.id === key.id ? { ...candidate, revokedAt: '2026-12-31T09:00:00.000Z' } : candidate));
      return { body: ChatKeyResponseSchema.parse(keys.find((candidate) => candidate.id === key.id)) };
    };
  }
  return { routes, saved, tried };
}

async function open(page: Page, path: string, options: { routes?: Record<string, FakeRoute>; language?: 'sv' | 'en' } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await fakeApi(page, ADMIN, options.routes ?? chatApi().routes);
  await page.context().addCookies([{ name: 'tl_lang', value: options.language ?? 'sv', url: 'http://127.0.0.1:4010' }]);
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return { problems };
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include('#main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('the tab is in the address, and an unknown one opens Settings', async ({ page }) => {
  const { problems } = await open(page, '/chat?tab=usage');
  await expect(page.getByRole('tab', { name: 'Användning' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Denna månad: december 2026' })).toBeVisible();

  await page.getByRole('tab', { name: 'På din webbplats' }).click();
  await expect(page).toHaveURL(/\/chat\?tab=website$/);
  await page.getByRole('tab', { name: 'Inställningar' }).click();
  await expect(page).toHaveURL(/\/chat$/);

  await page.goto('/chat?tab=nonsense');
  await expect(page.getByRole('tab', { name: 'Inställningar' })).toHaveAttribute('aria-selected', 'true');
  expect(problems).toEqual([]);
});

test('Settings shows the month and saves what the contract accepts', async ({ page }) => {
  const { routes, saved } = chatApi();
  await open(page, '/chat', { routes });
  await expect(page.getByRole('progressbar', { name: 'Besvarade meddelanden denna månad' })).toHaveAttribute('aria-valuenow', '85');

  // The contract's own messages, on their fields
  await page.getByLabel('Tillåtna webbplatser').fill('mobilfixarna.example');
  await page.getByLabel(/Kontaktformulär skickas till/).fill('inte en adress');
  await page.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(page.getByLabel('Tillåtna webbplatser')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel(/Kontaktformulär skickas till/)).toHaveAttribute('aria-invalid', 'true');
  expect(saved).toEqual([]);

  await page.getByLabel('Tillåtna webbplatser').fill('https://mobilfixarna.example\nhttps://www.mobilfixarna.example');
  await page.getByLabel(/Kontaktformulär skickas till/).fill('');
  // Product questions: the first website is offered as the store
  await page.getByRole('combobox', { name: 'Din webbutiks plattform' }).click();
  await page.getByRole('option', { name: 'Shopify' }).click();
  await expect(page.getByRole('combobox', { name: 'Din webbutik', exact: true })).toHaveText('https://mobilfixarna.example');
  await expect(page.getByText('Du har ändringar som inte är sparade.')).toBeVisible();
  await page.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(page.getByText('Chattens inställningar sparades', { exact: true })).toBeVisible();
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    allowedOrigins: ['https://mobilfixarna.example', 'https://www.mobilfixarna.example'],
    handOffEmail: null,
    productPlatform: 'shopify',
    productStore: 'https://mobilfixarna.example',
    conversationDays: 90,
  });
  await expect(page.getByText('Du har ändringar som inte är sparade.')).toHaveCount(0);
});

test('a change on Settings stays while another tab is open', async ({ page }) => {
  await open(page, '/chat');
  await page.getByLabel(/^Ton/).fill('kort och glad');
  await page.getByRole('tab', { name: 'Testa' }).click();
  await page.getByRole('tab', { name: 'Inställningar' }).click();
  await expect(page.getByLabel(/^Ton/)).toHaveValue('kort och glad');
});

test('the line to paste is built from the newest key; a new key and a revoke ask and update the list', async ({ page }) => {
  await open(page, '/chat?tab=website');
  await expect(page.getByLabel('Raden att klistra in')).toContainText('data-key="ck_live_first"');

  await page.getByRole('button', { name: 'Ny nyckel' }).click();
  await expect(page.getByText('Nyckeln skapades', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Raden att klistra in')).toContainText('data-key="ck_live_2"');
  await expect(page.getByRole('cell', { name: 'Fungerar, i raden ovan' })).toHaveCount(1);

  await page.getByRole('row', { name: /ck_live_first/ }).getByRole('button', { name: 'Återkalla' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question.getByRole('heading', { name: 'Återkalla nyckeln?' })).toBeVisible();
  await question.getByRole('button', { name: 'Återkalla' }).click();
  await expect(page.getByText('Nyckeln återkallades', { exact: true })).toBeVisible();
  await expect(page.getByRole('row', { name: /ck_live_first/ })).toContainText('Återkallad');
});

test('without a key the tab offers to make one', async ({ page }) => {
  await open(page, '/chat?tab=website', { routes: chatApi({ keys: [] }).routes });
  await expect(page.getByText('Skapa en chattnyckel först; raden byggs av den.')).toBeVisible();
  await page.getByRole('button', { name: 'Skapa en nyckel' }).click();
  await expect(page.getByLabel('Raden att klistra in')).toContainText('data-key="ck_live_1"');
});

test('Try it answers as the widget would, notes the contact form and shows an error in the log', async ({ page }) => {
  const { routes, tried } = chatApi();
  await open(page, '/chat?tab=try', { routes });
  const log = page.getByRole('log', { name: 'Testa' });
  await page.getByRole('textbox', { name: 'Meddelande' }).fill('Vad kostar en skärm?');
  await page.getByRole('button', { name: 'Skicka' }).click();
  await expect(log.getByText('1 890 kr')).toBeVisible();

  await page.getByRole('textbox', { name: 'Meddelande' }).fill('Jag vill prata med en människa');
  await page.keyboard.press('Enter');
  await expect(log.getByText('På webbplatsen ser besökaren nu kontaktformuläret.')).toBeVisible();
  expect(tried[1]).toMatchObject({ conversationId: '7b0d4b9e-2f6c-4d7a-9b1e-3c5f8a2d6e10' });

  await page.getByRole('textbox', { name: 'Meddelande' }).fill('fel');
  await page.keyboard.press('Enter');
  await expect(log.locator('li').last()).not.toHaveText('fel');
  await page.getByRole('button', { name: 'Ny konversation' }).click();
  await expect(log.getByText('1 890 kr')).toHaveCount(0);
});

test('Usage shows the month, the twelve months and what each column counts', async ({ page }) => {
  await open(page, '/chat?tab=usage');
  await expect(page.getByText('850 av 1 000 meddelanden besvarade (85 %).')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Vad kolumnerna räknar' })).toBeVisible();
  await expect(page.getByText('Skickade kontaktformulär')).toBeVisible();
});

test('Look checks the contract, previews the widget and saves only the look', async ({ page }) => {
  const { routes, saved } = chatApi();
  const { problems } = await open(page, '/chat?tab=look', { routes });
  await expect(page.frameLocator('iframe[title="Förhandsvisning av chatten"]').locator('body')).toBeAttached();

  await page.getByLabel('Botens namn').fill(' ');
  await page.getByLabel('Färg', { exact: true }).fill('blå');
  await page.getByRole('textbox', { name: 'Föreslagen fråga 1' }).fill('Öppettider?');
  await page.getByRole('textbox', { name: 'Föreslagen fråga 2' }).fill('Öppettider?');
  await page.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(page.getByLabel('Botens namn')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Färg', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('textbox', { name: 'Föreslagen fråga 2' })).toHaveAttribute('aria-invalid', 'true');
  expect(saved).toEqual([]);

  await page.getByLabel('Botens namn').fill('Fixy');
  await page.getByLabel('Färg', { exact: true }).fill('#0f766e');
  await page.getByRole('textbox', { name: 'Föreslagen fråga 2' }).fill('Vad kostar ett skärmbyte?');
  await page.locator('label', { hasText: 'Gnista' }).click();
  await expect(page.getByRole('radio', { name: 'Gnista' })).toBeChecked();
  await page.getByRole('button', { name: 'Spara ändringar' }).click();
  await expect(page.getByText('Sparat: besökarna ser det på nästa sida de öppnar', { exact: true })).toBeVisible();
  expect(saved).toEqual([
    {
      look: expect.objectContaining({ botName: 'Fixy', color: '#0f766e', launcherIcon: 'sparkle', suggestions: ['Öppettider?', 'Vad kostar ett skärmbyte?'], logoUrl: null }),
    },
  ]);
  // Its own route: the Settings tab's fields are not sent
  expect(saved[0]).not.toHaveProperty('look.allowedOrigins');

  await page.getByRole('radio', { name: 'Mobil' }).click();
  await expect(page.locator('iframe[title="Förhandsvisning av chatten"]')).toHaveAttribute('width', '360');
  expect(problems).toEqual([]);
});

for (const language of ['sv', 'en'] as const) {
  for (const tab of ['settings', 'look', 'website', 'try', 'usage'] as const) {
    test(`${tab} passes axe, ${language}`, async ({ page }) => {
      const { problems } = await open(page, `/chat?tab=${tab}`, { language });
      await expect(page.getByRole('tabpanel')).toBeVisible();
      await expect(page.getByRole('tabpanel').locator('[aria-hidden=true].animate-pulse')).toHaveCount(0);
      await expectNoAxeViolations(page);
      expect(problems).toEqual([]);
    });
  }
}
