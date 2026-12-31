import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ChatConversationPageSchema,
  ChatConversationResponseSchema,
  ChatUnansweredResponseSchema,
  SuccessResponseSchema,
  type ChatConversationListItem,
  type ChatUnansweredResponse,
} from '@tradeloom/contracts';
import { fakeApi, type FakeRoute, type FakeShop } from './fake-api';

// Conversations and Unanswered questions (docs/design/dashboard-redesign.md → Order, step 4d)
// against the fake API: the filter, the search and the open conversation in the address, the
// conversation beside the list, Delete through its question, an unanswered question opening its
// conversation, the empty states, and axe in light and dark, Swedish and English, desktop and phone.

const ADMIN: FakeShop = { user: { role: 'TENANT_ADMIN', features: ['chat'] } };

const conversation = (fields: Partial<ChatConversationListItem> & Pick<ChatConversationListItem, 'id' | 'firstMessage'>): ChatConversationListItem => ({
  messageCount: 2,
  handedOff: false,
  handOffReason: null,
  createdAt: '2026-12-30T09:13:00.000Z',
  lastMessageAt: '2026-12-30T09:15:00.000Z',
  notAnsweredCount: 0,
  lead: null,
  ...fields,
});

const CONVERSATIONS: ChatConversationListItem[] = [
  conversation({
    id: 'conv-1',
    firstMessage: 'Kan ni byta skärm på en iPhone 13 i dag?',
    messageCount: 4,
    handedOff: true,
    handOffReason: 'booking',
    lead: { id: 'lead-1', name: 'Sara Lind', status: 'new' },
  }),
  conversation({ id: 'conv-2', firstMessage: 'Har ni öppet på nyårsdagen?', notAnsweredCount: 1, lastMessageAt: '2026-12-29T16:40:00.000Z' }),
  conversation({ id: 'conv-3', firstMessage: 'Vad kostar ett batteribyte?', lastMessageAt: '2026-12-28T11:05:00.000Z' }),
];

const MESSAGES = [
  { id: 'm-1', role: 'user', text: 'Kan ni byta skärm på en iPhone 13 i dag?', notAnswered: false, feedback: null, createdAt: '2026-12-30T09:13:00.000Z' },
  { id: 'm-2', role: 'assistant', text: 'Ett skärmbyte på iPhone 13 kostar **1 890 kr**. Vill du boka en tid?', notAnswered: false, feedback: 'up', createdAt: '2026-12-30T09:13:05.000Z' },
];

const UNANSWERED: ChatUnansweredResponse = ChatUnansweredResponseSchema.parse({
  questions: 3,
  groups: [
    {
      count: 2,
      lastAskedAt: '2026-12-29T16:40:00.000Z',
      questions: [
        { text: 'Har ni öppet på nyårsdagen?', askedAt: '2026-12-29T16:40:00.000Z', conversationId: 'conv-2' },
        { text: 'Öppet nyårsdagen?', askedAt: '2026-12-27T10:00:00.000Z', conversationId: 'conv-3' },
      ],
    },
    { count: 1, lastAskedAt: '2026-12-26T12:00:00.000Z', questions: [{ text: 'Lagar ni drönare?', askedAt: '2026-12-26T12:00:00.000Z', conversationId: 'conv-1' }] },
  ],
});

/** The conversations API over a list the tests change: filtered and searched, a delete removes the row */
function conversationsApi(options: { conversations?: ChatConversationListItem[]; unanswered?: ChatUnansweredResponse } = {}) {
  let rows = (options.conversations ?? CONVERSATIONS).map((row) => ({ ...row }));
  const queries: URLSearchParams[] = [];
  const deleted: string[] = [];
  const routes: Record<string, FakeRoute> = {
    'GET /chat/conversations': (_body, url) => {
      queries.push(url.searchParams);
      const filter = url.searchParams.get('filter');
      const search = url.searchParams.get('search')?.toLowerCase();
      const data = rows.filter(
        (row) =>
          (!filter || (filter === 'not_answered' && row.notAnsweredCount > 0) || (filter === 'handed_off' && row.handedOff)) &&
          (!search || (row.firstMessage ?? '').toLowerCase().includes(search) || (row.lead?.name.toLowerCase().includes(search) ?? false)),
      );
      return { body: ChatConversationPageSchema.parse({ data, meta: { total: data.length, page: 1, limit: 25, totalPages: data.length ? 1 : 0 } }) };
    },
    'GET /chat/unanswered': () => ({ body: options.unanswered ?? UNANSWERED }),
  };
  for (const row of rows) {
    routes[`GET /chat/conversations/${row.id}`] = () => ({ body: ChatConversationResponseSchema.parse({ ...row, messages: MESSAGES }) });
    routes[`DELETE /chat/conversations/${row.id}`] = () => {
      deleted.push(row.id);
      rows = rows.filter((candidate) => candidate.id !== row.id);
      return { body: SuccessResponseSchema.parse({ success: true }) };
    };
  }
  return { routes, queries, deleted };
}

async function open(page: Page, path: string, options: { routes?: Record<string, FakeRoute>; theme?: 'light' | 'dark'; language?: 'sv' | 'en' } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await fakeApi(page, ADMIN, options.routes ?? conversationsApi().routes);
  await page.emulateMedia({ colorScheme: options.theme ?? 'light' });
  await page.context().addCookies([{ name: 'tl_lang', value: options.language ?? 'sv', url: 'http://127.0.0.1:4010' }]);
  await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  return { problems };
}

async function expectNoAxeViolations(page: Page, include = '#main') {
  const { violations } = await new AxeBuilder({ page }).include(include).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

/** The row's (computer) or card's (phone) link to a conversation */
const conversationLink = (page: Page, text: string) => page.locator('#main').getByRole('link', { name: new RegExp(text) }).filter({ visible: true });
const sheet = (page: Page) => page.getByRole('dialog');

test('the filter is in the address and sent to the API, and back returns', async ({ page }) => {
  const { routes, queries } = conversationsApi();
  const { problems } = await open(page, '/chat/conversations', { routes });
  await expect(conversationLink(page, 'byta skärm')).toBeVisible();
  await expect(page.locator('#main').getByText('Förfrågan: Ny').filter({ visible: true })).toBeVisible();
  expect(queries.at(-1)?.has('filter')).toBe(false);

  await page.getByRole('radio', { name: 'Inte besvarade' }).click();
  await expect(page).toHaveURL(/\/chat\/conversations\?filter=not_answered$/);
  await expect(conversationLink(page, 'nyårsdagen')).toBeVisible();
  await expect(conversationLink(page, 'byta skärm')).toHaveCount(0);
  expect(queries.at(-1)?.get('filter')).toBe('not_answered');

  await page.goBack();
  await expect(page).toHaveURL(/\/chat\/conversations$/);
  await expect(conversationLink(page, 'byta skärm')).toBeVisible();
  expect(problems).toEqual([]);
});

test('the search waits for a pause, goes into the address and is cleared from the empty state', async ({ page }) => {
  const { routes, queries } = conversationsApi();
  await open(page, '/chat/conversations', { routes });
  await page.getByRole('searchbox', { name: 'Sök i konversationerna' }).fill('sara');
  await expect(page).toHaveURL(/search=sara/);
  expect(queries.at(-1)?.get('search')).toBe('sara');
  await expect(conversationLink(page, 'byta skärm')).toBeVisible();
  await expect(conversationLink(page, 'nyårsdagen')).toHaveCount(0);

  await page.getByRole('searchbox', { name: 'Sök i konversationerna' }).fill('drönare');
  await expect(page.getByText('Ingen konversation innehåller ”drönare”')).toBeVisible();
  await page.getByRole('button', { name: 'Rensa sökningen och filtret' }).click();
  await expect(page).toHaveURL(/\/chat\/conversations$/);
  await expect(page.getByRole('searchbox', { name: 'Sök i konversationerna' })).toHaveValue('');
  await expect(conversationLink(page, 'nyårsdagen')).toBeVisible();
});

test('a row opens the conversation beside the list, with its lead', async ({ page }) => {
  await open(page, '/chat/conversations');
  await conversationLink(page, 'byta skärm').click();
  await expect(page).toHaveURL(/conversation=conv-1/);
  await expect(sheet(page).getByRole('heading', { name: 'Konversation' })).toBeVisible();
  await expect(sheet(page).getByText('Kontaktformuläret visades: Bokningsförfrågan')).toBeVisible();
  await expect(sheet(page).getByText('1 890 kr')).toBeVisible();
  await expect(sheet(page).getByRole('link', { name: 'Öppna förfrågan' })).toHaveAttribute('href', '/chat/leads?status=all&lead=lead-1');

  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/chat\/conversations$/);
});

test('Delete asks first, then removes the conversation and closes', async ({ page }) => {
  const { routes, deleted } = conversationsApi();
  await open(page, '/chat/conversations?conversation=conv-1', { routes });
  await sheet(page).getByRole('button', { name: 'Ta bort konversationen' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question.getByText('Dess meddelanden och kontaktformuläret Sara Lind skickade tas bort.')).toBeVisible();
  await question.getByRole('button', { name: 'Avbryt' }).click();
  expect(deleted).toEqual([]);

  await sheet(page).getByRole('button', { name: 'Ta bort konversationen' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Ta bort konversationen' }).click();
  await expect(page.getByText('Konversationen togs bort', { exact: true })).toBeVisible();
  expect(deleted).toEqual(['conv-1']);
  await expect(page).toHaveURL(/\/chat\/conversations$/);
  await expect(conversationLink(page, 'byta skärm')).toHaveCount(0);
  await expect(conversationLink(page, 'nyårsdagen')).toBeVisible();
});

test('no conversations yet says where they come from', async ({ page }) => {
  await open(page, '/chat/conversations', { routes: conversationsApi({ conversations: [] }).routes });
  await expect(page.getByText('Inga konversationer på din webbplats än')).toBeVisible();
  await expect(page.getByText('De hamnar här när en besökare skriver i chatten.')).toBeVisible();
});

test('an unanswered question opens its conversation beside the list', async ({ page }) => {
  const { problems } = await open(page, '/chat/unanswered');
  await expect(page.getByText('3 frågor i 2 grupper.', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Har ni öppet på nyårsdagen?' })).toBeVisible();
  await expect(page.getByText('Ställd 2 gånger, senast', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lägg till ett svar' })).toHaveAttribute('href', '/chat?tab=knowledge');

  await page.getByRole('link', { name: 'Öppet nyårsdagen?' }).click();
  await expect(page).toHaveURL(/\/chat\/unanswered\?conversation=conv-3$/);
  await expect(sheet(page).getByRole('heading', { name: 'Konversation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/chat\/unanswered$/);
  expect(problems).toEqual([]);
});

test('every question answered says so', async ({ page }) => {
  await open(page, '/chat/unanswered', { routes: conversationsApi({ unanswered: { questions: 0, groups: [] } }).routes });
  await expect(page.getByText('Boten har svarat på alla frågor')).toBeVisible();
});

for (const theme of ['light', 'dark'] as const) {
  for (const language of ['sv', 'en'] as const) {
    test(`Conversations passes axe, ${theme}, ${language}`, async ({ page }) => {
      const { problems } = await open(page, '/chat/conversations', { theme, language });
      await expect(conversationLink(page, 'byta skärm')).toBeVisible();
      await expectNoAxeViolations(page);
      await conversationLink(page, 'byta skärm').click();
      await expect(sheet(page).getByText('1 890 kr')).toBeVisible();
      await page.waitForTimeout(400);
      await expectNoAxeViolations(page, '[role=dialog]');
      expect(problems).toEqual([]);
    });

    test(`Unanswered questions passes axe, ${theme}, ${language}`, async ({ page }) => {
      const { problems } = await open(page, '/chat/unanswered', { theme, language });
      await expect(page.locator('#main li').first()).toBeVisible();
      await expectNoAxeViolations(page);
      expect(problems).toEqual([]);
    });
  }
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the conversations are cards that open the sheet, and pass axe', async ({ page }) => {
    await open(page, '/chat/conversations', { theme: 'dark' });
    await expect(conversationLink(page, 'byta skärm')).toBeVisible();
    await expect(page.locator('#main table')).toBeHidden();
    await expectNoAxeViolations(page);
    await conversationLink(page, 'byta skärm').click();
    await expect(sheet(page).getByText('1 890 kr')).toBeVisible();
  });
});
