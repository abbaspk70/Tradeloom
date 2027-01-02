import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ChatKnowledgeRebuildResponseSchema,
  ChatPriceListGetResponseSchema,
  ChatPriceListResponseSchema,
  type ChatPriceListResponse,
  ChatKnowledgeSourceValues,
  ChatKnowledgeSummaryResponseSchema,
  ChatQuestionListResponseSchema,
  ChatQuestionResponseSchema,
  ChatSimpleServiceImportResultSchema,
  ChatSimpleServiceListResponseSchema,
  ChatSimpleServiceResponseSchema,
  ChatWebPageListResponseSchema,
  ChatWebPageResponseSchema,
  ChatWebPagesAddedResponseSchema,
  SuccessResponseSchema,
  TradeInPageTemplatesResponseSchema,
  type ChatQuestionResponse,
  type ChatSimpleServiceResponse,
  type ChatWebPageResponse,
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
// the keys, Try it, Usage, Look, Knowledge (questions, services and their import, web pages),
// and axe in Swedish and English, desktop and phone.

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
  Object.assign(routes, knowledgeRoutes(saved));
  for (const key of keys) {
    routes[`POST /chat/keys/${key.id}/revoke`] = () => {
      keys = keys.map((candidate) => (candidate.id === key.id ? { ...candidate, revokedAt: '2026-12-31T09:00:00.000Z' } : candidate));
      return { body: ChatKeyResponseSchema.parse(keys.find((candidate) => candidate.id === key.id)) };
    };
  }
  return { routes, saved, tried };
}

const AT = '2026-12-01T10:00:00.000Z';
// Every kind of fact, none yet (the summary counts each kind)
const NO_FACTS = Object.fromEntries(ChatKnowledgeSourceValues.map((source) => [source, 0]));
const QUESTION = (id: string, question: string, answer: string): ChatQuestionResponse => ({ id, question, answer, createdAt: AT, updatedAt: AT });
const SERVICE = (id: string, name: string, fields: Partial<ChatSimpleServiceResponse> = {}): ChatSimpleServiceResponse => ({
  id,
  name,
  category: null,
  price: null,
  priceIsFrom: false,
  priceTo: null,
  duration: null,
  description: null,
  link: null,
  bookingLink: null,
  createdAt: AT,
  updatedAt: AT,
  ...fields,
});
const WEB_PAGE = (id: string, url: string, fields: Partial<ChatWebPageResponse> = {}): ChatWebPageResponse => ({
  id,
  url,
  included: true,
  status: 'read',
  title: null,
  error: null,
  readAt: '2026-12-20T10:00:00.000Z',
  createdAt: AT,
  updatedAt: AT,
  parts: 3,
  ...fields,
});

/**
 * What the bot knows over questions, services and web pages the tests change; each change is
 * also noted in `saved` with its route. A page added waits to be read until it has been asked
 * for twice.
 */
const PRICE_LIST = (url: string): ChatPriceListResponse => ({
  url,
  status: 'waiting',
  problem: null,
  created: 0,
  updated: 0,
  unchanged: 0,
  removed: 0,
  readAt: null,
  appliedAt: null,
  updatedAt: '2027-01-02T09:00:00.000Z',
});

function knowledgeRoutes(saved: unknown[]) {
  let priceList: ChatPriceListResponse | null = null;
  let priceListReads = 0;
  let applyAsked = false;
  let questions = [QUESTION('question-1', 'Behöver jag boka tid?', 'Nej, kom in när du vill.')];
  let services = [SERVICE('service-1', 'Skärmbyte', { category: 'Mobil', price: 1890, priceIsFrom: true, duration: '1 h' }), SERVICE('service-2', 'Felsökning')];
  let pages = [WEB_PAGE('page-1', 'https://mobilfixarna.example/frakt', { title: 'Frakt' })];
  let pageReads = 0;
  const routes: Record<string, FakeRoute> = {
    'GET /chat/knowledge': () => ({
      body: ChatKnowledgeSummaryResponseSchema.parse({
        total: 12 + questions.length + services.length,
        bySource: { ...NO_FACTS, chat_service: services.length, location: 2, business: 1, faq: questions.length, web_page: 9 },
        updatedAt: '2026-12-30T08:00:00.000Z',
      }),
    }),
    'POST /chat/knowledge/rebuild': () => {
      saved.push({ rebuild: true });
      return { body: ChatKnowledgeRebuildResponseSchema.parse({ queued: true }) };
    },
    'GET /chat/questions': () => ({ body: ChatQuestionListResponseSchema.parse(questions) }),
    'POST /chat/questions': (body) => {
      saved.push({ question: body });
      const made = QUESTION(`question-${questions.length + 1}`, (body as ChatQuestionResponse).question, (body as ChatQuestionResponse).answer);
      questions = [...questions, made];
      routes[`PUT /chat/questions/${made.id}`] = questionChange(made.id);
      routes[`DELETE /chat/questions/${made.id}`] = questionRemove(made.id);
      return { body: ChatQuestionResponseSchema.parse(made) };
    },
    // The price list from a link: a saved address is read after two more looks, first held
    // (it would remove most services), then applied when asked
    'GET /chat/price-list': () => {
      priceListReads += 1;
      if (priceList?.status === 'waiting' && priceListReads > 2) {
        priceList = applyAsked
          ? { ...priceList, status: 'read', problem: null, created: 3, updated: 1, removed: 18, unchanged: 0, readAt: '2027-01-02T04:00:00.000Z', appliedAt: '2027-01-02T04:00:00.000Z' }
          : { ...priceList, status: 'held', problem: { kind: 'wouldRemove', removing: 18, existing: 20 }, readAt: '2027-01-02T04:00:00.000Z' };
      }
      return { body: ChatPriceListGetResponseSchema.parse(priceList) };
    },
    'PUT /chat/price-list': (body) => {
      saved.push({ priceList: body });
      const { url } = body as { url: string | null };
      priceList = url ? PRICE_LIST(url) : null;
      priceListReads = 0;
      return { body: ChatPriceListGetResponseSchema.parse(priceList) };
    },
    'POST /chat/price-list/read': (body) => {
      saved.push({ priceListRead: body });
      applyAsked = (body as { applyRemovals: boolean }).applyRemovals;
      priceList = priceList && { ...priceList, status: 'waiting' };
      priceListReads = 0;
      return { body: ChatPriceListResponseSchema.parse(priceList) };
    },
    'GET /chat/services': () => ({ body: ChatSimpleServiceListResponseSchema.parse(services) }),
    'POST /chat/services': (body) => {
      saved.push({ service: body });
      const made = SERVICE(`service-${services.length + 1}`, (body as ChatSimpleServiceResponse).name, body as Partial<ChatSimpleServiceResponse>);
      services = [...services, made];
      return { body: ChatSimpleServiceResponseSchema.parse(made) };
    },
    'POST /chat/services/import': (body) => {
      const { rows, removeMissing, dryRun } = body as { rows: { name: string }[]; removeMissing: boolean; dryRun: boolean };
      saved.push({ import: body });
      const named = new Set(rows.map((row) => row.name));
      const removed = removeMissing ? services.filter((service) => !named.has(service.name)) : [];
      const known = new Set(services.map((service) => service.name));
      const result = ChatSimpleServiceImportResultSchema.parse({
        dryRun,
        created: rows.filter((row) => !known.has(row.name)).length,
        updated: rows.filter((row) => known.has(row.name)).length,
        unchanged: 0,
        removed: removed.length,
        rows: [
          ...rows.map((row) => ({ name: row.name, action: known.has(row.name) ? 'update' : 'create' })),
          ...removed.map((service) => ({ name: service.name, action: 'remove' })),
        ],
      });
      if (!dryRun) {
        services = [...services.filter((service) => !removed.includes(service) && !named.has(service.name)), ...rows.map((row, index) => SERVICE(`imported-${index}`, row.name, row))];
      }
      return { body: result };
    },
    'GET /chat/pages': () => {
      pageReads += 1;
      // A page waiting to be read is read once the list has been asked for twice more
      pages = pages.map((page) => (page.status === 'waiting' && pageReads > 2 ? { ...page, status: 'read', title: 'Om oss', parts: 2 } : page));
      return { body: ChatWebPageListResponseSchema.parse(pages) };
    },
    'POST /chat/pages': (body) => {
      saved.push({ pages: body });
      const { urls } = body as { urls: string[] };
      pages = [...pages, ...urls.map((url, index) => WEB_PAGE(`page-new-${index}`, url, { status: 'waiting', readAt: null, parts: 0 }))];
      pageReads = 0;
      return { body: ChatWebPagesAddedResponseSchema.parse({ added: urls.length, skipped: [], moreSkipped: 0 }) };
    },
    'PUT /chat/pages/page-1': (body) => {
      saved.push({ page: body });
      pages = pages.map((page) => (page.id === 'page-1' ? { ...page, ...(body as object) } : page));
      return { body: ChatWebPageResponseSchema.parse(pages[0]) };
    },
    'GET /trade-in/page-templates': () => ({
      body: TradeInPageTemplatesResponseSchema.parse({
        descriptionTemplate: null,
        seoTitleTemplate: null,
        seoDescriptionTemplate: null,
        faq: [
          { question: 'Hur får jag betalt?', answer: 'Till ditt konto inom två dagar.' },
          { question: 'Vad får jag för min {entity_name}?', answer: 'Upp till {max_price}.' },
        ],
      }),
    }),
  };
  const questionChange = (id: string): FakeRoute => (body) => {
    saved.push({ question: body, id });
    questions = questions.map((item) => (item.id === id ? { ...item, ...(body as object) } : item));
    return { body: ChatQuestionResponseSchema.parse(questions.find((item) => item.id === id)) };
  };
  const questionRemove = (id: string): FakeRoute => () => {
    saved.push({ removed: id });
    questions = questions.filter((item) => item.id !== id);
    return { body: SuccessResponseSchema.parse({ success: true }) };
  };
  routes['PUT /chat/questions/question-1'] = questionChange('question-1');
  routes['DELETE /chat/questions/question-1'] = questionRemove('question-1');
  return routes;
}

async function open(page: Page, path: string, options: { routes?: Record<string, FakeRoute>; language?: 'sv' | 'en'; shop?: FakeShop; theme?: 'light' | 'dark' } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error' || message.text().startsWith('Failed to load resource')) return;
    // axe-core adds a style element in every frame it checks; in the Look tab's widget preview
    // (a srcdoc frame under the page's CSP) the policy refuses it. Its script has no address,
    // unlike every script of ours (the widget is /chat-widget.js), so only axe's is skipped.
    if (message.location().url === '' && message.text().startsWith('Applying inline style violates')) return;
    problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await fakeApi(page, options.shop ?? ADMIN, options.routes ?? chatApi().routes);
  await page.emulateMedia({ colorScheme: options.theme ?? 'light' });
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

test('the step-by-step help shows the steps of the chosen website builder', async ({ page }) => {
  await open(page, '/chat?tab=website');
  await expect(page.getByRole('list', { name: /^Steg för/ })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Din webbplats är byggd med' }).click();
  await page.getByRole('option', { name: 'Shopify' }).click();
  const steps = page.getByRole('list', { name: 'Steg för Shopify' });
  await expect(steps.getByRole('listitem')).toHaveCount(5);
  await expect(steps).toContainText('Sök efter </body>');
  await page.getByRole('combobox', { name: 'Din webbplats är byggd med' }).click();
  await page.getByRole('option', { name: 'Wix' }).click();
  await expect(page.getByRole('list', { name: 'Steg för Wix' })).toContainText('Body – slut');
  await expect(page.getByText(/egen ansluten domän/)).toBeVisible();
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

test('Knowledge counts the facts and adds a question from a suggestion, edits it and removes it through a question', async ({ page }) => {
  const api = chatApi();
  const { problems } = await open(page, '/chat?tab=knowledge', { routes: api.routes });
  const counts = page.getByRole('table').filter({ hasText: 'Fakta' });
  await expect(counts.getByRole('row', { name: /Dina tjänster och priser/ })).toContainText('2');
  await expect(counts.getByRole('row', { name: /Totalt/ })).toContainText('15');

  await page.getByRole('button', { name: 'Hur kan jag betala?' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till en fråga' });
  await expect(dialog.getByLabel('Fråga')).toHaveValue('Hur kan jag betala?');
  await dialog.getByRole('button', { name: 'Spara' }).click();
  await expect(dialog.getByLabel('Svar')).toHaveAttribute('aria-invalid', 'true');
  expect(api.saved).toEqual([]);
  await dialog.getByLabel('Svar').fill('Med kort eller Swish.');
  await dialog.getByRole('button', { name: 'Spara' }).click();
  await expect(dialog).toHaveCount(0);
  expect(api.saved).toEqual([{ question: { question: 'Hur kan jag betala?', answer: 'Med kort eller Swish.' } }]);
  await expect(page.getByText('Med kort eller Swish.')).toBeVisible();
  // A question the shop has answered is no longer suggested; the count follows
  await expect(page.getByRole('button', { name: 'Hur kan jag betala?' })).toHaveCount(0);
  await expect(counts.getByRole('row', { name: /Totalt/ })).toContainText('16');

  await page.getByRole('button', { name: 'Redigera ”Behöver jag boka tid?”' }).click();
  await page.getByRole('dialog', { name: 'Redigera frågan' }).getByLabel('Svar').fill('Nej, men ring gärna först.');
  await page.getByRole('dialog').getByRole('button', { name: 'Spara' }).click();
  await expect(page.getByText('Nej, men ring gärna först.')).toBeVisible();

  await page.getByRole('button', { name: 'Ta bort ”Behöver jag boka tid?”' }).click();
  const question = page.getByRole('alertdialog', { name: 'Ta bort frågan?' });
  await question.getByRole('button', { name: 'Ta bort' }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByText('Nej, men ring gärna först.')).toHaveCount(0);
  expect(api.saved.slice(1)).toEqual([{ question: { question: 'Behöver jag boka tid?', answer: 'Nej, men ring gärna först.' }, id: 'question-1' }, { removed: 'question-1' }]);

  await page.getByRole('button', { name: 'Läs in på nytt' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Allt läses in på nytt inom några sekunder' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Läs in på nytt' })).toBeDisabled();
  expect(problems).toEqual([]);
});

test('a service’s prices are checked before it is saved, and the list shows them by category', async ({ page }) => {
  const api = chatApi();
  const { problems } = await open(page, '/chat?tab=knowledge', { routes: api.routes });
  const list = page.locator('#chat-services');
  await expect(list.getByRole('columnheader', { name: 'Mobil' })).toBeVisible();
  await expect(list.getByRole('columnheader', { name: 'Övrigt' })).toBeVisible();
  await expect(list.getByRole('row', { name: /Skärmbyte/ })).toContainText('från 1 890');
  await expect(list.getByRole('row', { name: /Felsökning/ })).toContainText('Efter bedömning');

  await list.getByRole('button', { name: 'Lägg till' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till en tjänst' });
  await dialog.getByLabel('Tjänst', { exact: true }).fill('Batteribyte');
  await dialog.getByLabel('Pris', { exact: true }).fill('gratis');
  await dialog.getByLabel('Sida på din webbplats').fill('http://mobilfixarna.example/batteri');
  await dialog.getByRole('button', { name: 'Spara' }).click();
  await expect(dialog.getByText('Ett pris som 499 eller 499,50')).toBeVisible();
  await dialog.getByLabel('Pris', { exact: true }).fill('499');
  await dialog.getByLabel(/^Till/).fill('300');
  await dialog.getByRole('button', { name: 'Spara' }).click();
  await expect(dialog.getByText('Ett intervall behöver ett pris, och ”till” över det')).toBeVisible();
  await dialog.getByLabel(/^Till/).fill('900');
  await dialog.getByRole('button', { name: 'Spara' }).click();
  await expect(dialog.getByLabel('Sida på din webbplats')).toHaveAttribute('aria-invalid', 'true');
  expect(api.saved).toEqual([]);
  await dialog.getByLabel('Sida på din webbplats').fill('https://mobilfixarna.example/batteri');
  await dialog.getByRole('button', { name: 'Spara' }).click();
  await expect(dialog).toHaveCount(0);
  expect(api.saved).toEqual([
    {
      service: {
        name: 'Batteribyte',
        category: null,
        price: 499,
        priceIsFrom: false,
        priceTo: 900,
        duration: null,
        description: null,
        link: 'https://mobilfixarna.example/batteri',
        bookingLink: null,
      },
    },
  ]);
  await expect(list.getByRole('row', { name: /Batteribyte/ })).toContainText('499–900');
  expect(problems).toEqual([]);
});

test('Import CSV shows the dry run and asks before it removes the services the file leaves out', async ({ page }) => {
  const api = chatApi();
  const { problems } = await open(page, '/chat?tab=knowledge', { routes: api.routes });
  await page.getByRole('button', { name: 'Importera CSV' }).click();
  const dialog = page.getByRole('dialog', { name: 'Importera tjänster från en CSV-fil' });
  await dialog.getByLabel('CSV-fil').setInputFiles({ name: 'tjanster.csv', mimeType: 'text/csv', buffer: Buffer.from('Service;Price\nSkärmbyte;1990\nBatteribyte;499\n') });
  await expect(dialog.getByText('1 nya, 1 ändrade, 0 oförändrade')).toBeVisible();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Batteribyte' })).toContainText('Ny');

  await dialog.getByLabel(/Ta också bort de tjänster som inte finns i filen/).click();
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Felsökning' })).toContainText('Borttagen');
  await dialog.getByRole('button', { name: 'Importera och ta bort' }).click();
  const question = page.getByRole('alertdialog', { name: 'Ta bort tjänsterna som inte finns i filen?' });
  await expect(question).toContainText('Ta bort en tjänst som inte finns i filen?');
  await question.getByRole('button', { name: 'Importera och ta bort' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Importerat: 1 nya, 1 ändrade, 1 borttagna.' })).toBeVisible();
  const imports = api.saved.map((entry) => (entry as { import?: { removeMissing: boolean; dryRun: boolean } }).import).filter(Boolean);
  expect(imports.map((entry) => [entry?.removeMissing, entry?.dryRun])).toEqual([
    [false, true],
    [true, true],
    [true, false],
  ]);
  await expect(page.locator('#chat-services').getByRole('row', { name: /Felsökning/ })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('a file with errors imports nothing and names each row', async ({ page }) => {
  const api = chatApi();
  await open(page, '/chat?tab=knowledge', { routes: api.routes });
  await page.getByRole('button', { name: 'Importera CSV' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('CSV-fil').setInputFiles({ name: 'fel.csv', mimeType: 'text/csv', buffer: Buffer.from('Service;Price\nSkärmbyte;cirka 500\n') });
  await expect(dialog.getByRole('alert')).toContainText('Inget importerades');
  await expect(dialog.getByRole('alert')).toContainText('Rad 2: priset ”cirka 500”');
  expect(api.saved).toEqual([]);
});

test('a price list link is saved and read, and a read that would remove most services waits for the shop', async ({ page }) => {
  const api = chatApi();
  const { problems } = await open(page, '/chat?tab=knowledge', { routes: api.routes });
  const card = page.locator('#chat-price-list');
  const address = 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv';
  await card.getByLabel('Adress till CSV-filen').fill(address);
  await card.getByRole('button', { name: 'Spara och läs' }).click();
  expect(api.saved).toEqual([{ priceList: { url: address } }]);
  await expect(card.getByText('Läser filen…')).toBeVisible();
  // Read again every few seconds while it waits
  await expect(card).toContainText('Filen skulle ta bort 18 av dina 20 tjänster.', { timeout: 10_000 });
  await expect(card).toContainText('Väntar på dig');

  await card.getByRole('button', { name: 'Lägg in och ta bort' }).click();
  expect(api.saved.at(-1)).toEqual({ priceListRead: { applyRemovals: true } });
  await expect(card).toContainText('3 tillagda, 1 ändrade, 18 borttagna, 0 oförändrade.', { timeout: 10_000 });
  await expect(card).toContainText('Uppdaterad');
  expect(problems).toEqual([]);
});

test('web pages are added by address, waited for until read, and unticked', async ({ page }) => {
  const api = chatApi();
  const { problems } = await open(page, '/chat?tab=knowledge', { routes: api.routes });
  const card = page.locator('#chat-web-pages');
  await card.getByLabel('Sidornas adresser').fill('https://mobilfixarna.example/om-oss\nhttp://mobilfixarna.example/gammal');
  await card.getByRole('button', { name: 'Lägg till sidor' }).click();
  await expect(card.getByRole('status')).toContainText('1 sida tillagd.');
  await expect(card.getByRole('status')).toContainText('http://mobilfixarna.example/gammal: Inte en https-adress');
  expect(api.saved).toEqual([{ pages: { urls: ['https://mobilfixarna.example/om-oss'] } }]);
  const added = card.getByRole('row', { name: /om-oss/ });
  await expect(added).toContainText('Väntar på att läsas…');
  // Read again every few seconds while it waits
  await expect(added).toContainText('2 delar', { timeout: 10_000 });

  await card.getByRole('checkbox', { name: 'Boten läser https://mobilfixarna.example/frakt' }).click();
  await expect(card.getByRole('row', { name: /frakt/ })).toContainText('Läses inte av boten');
  expect(api.saved.at(-1)).toEqual({ page: { included: false } });
  expect(problems).toEqual([]);
});

test('a shop with trade-in sees which of its pages’ questions the bot uses', async ({ page }) => {
  await open(page, '/chat?tab=knowledge', { shop: { user: { role: 'TENANT_ADMIN', features: ['chat', 'trade_in'] } } });
  const section = page.getByRole('heading', { name: /Inbytessidor/ });
  await expect(section).toContainText('1 används av boten, 1 utelämnade');
  await expect(page.getByText('Vad får jag för min {entity_name}?')).toBeVisible();
  await expect(page.getByText('Hur får jag betalt?')).toBeHidden();
  await page.getByText('Visa de 1 som boten använder').click();
  await expect(page.getByText('Hur får jag betalt?')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  for (const language of ['sv', 'en'] as const) {
    for (const tab of ['settings', 'look', 'website', 'knowledge', 'try', 'usage'] as const) {
      test(`${tab} passes axe, ${theme}, ${language}`, async ({ page }) => {
        const { problems } = await open(page, `/chat?tab=${tab}`, { language, theme });
        await expect(page.getByRole('tabpanel')).toBeVisible();
        await expect(page.getByRole('tabpanel').locator('[aria-hidden=true].animate-pulse')).toHaveCount(0);
        await expectNoAxeViolations(page);
        expect(problems).toEqual([]);
      });
    }
  }
}

test('the Chatbot screen follows a dark device', async ({ page }) => {
  await open(page, '/chat', { theme: 'dark' });
  await expect(page.locator('html')).toHaveClass('dark');
});
