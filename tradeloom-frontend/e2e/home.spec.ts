import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  BusinessProfileResponseSchema,
  ChatKnowledgeSourceSchema,
  ChatConversationPageSchema,
  ChatKnowledgeSummaryResponseSchema,
  ChatLeadPageSchema,
  ChatLeadResponseSchema,
  ChatSettingsResponseSchema,
  ChatStatisticsResponseSchema,
  ChatUnansweredResponseSchema,
  ShopBillingSchema,
  ShopLocationListSchema,
  type ChatLeadListItem,
} from '@tradeloom/contracts';
import { fakeApi, type FakeRoute, type FakeShop } from './fake-api';

// The dashboard home (docs/design/dashboard-redesign.md → Order, step 4b) against the fake API:
// the setup path while the chat is not on the website, the customers waiting once it is,
// what Staff see, and axe in light and dark, Swedish and English, desktop and phone.

const ADMIN: FakeShop = { user: { role: 'TENANT_ADMIN', features: ['chat'] } };
const STAFF: FakeShop = { user: { role: 'USER', features: ['chat'] } };

const CHAT_KNOWLEDGE_SOURCES = ChatKnowledgeSourceSchema.options;
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const LEADS: ChatLeadListItem[] = [
  {
    id: 'lead-1',
    name: 'Sara Lind',
    email: 'sara@example.test',
    phone: '0701234567',
    question: 'Kan ni byta skärm på en iPhone 13 i dag?',
    preferredTime: 'Fredag efter 15',
    bookedTime: null,
    bookedAt: null,
    locationId: null,
    reason: 'booking',
    status: 'new',
    statusChangedAt: null,
    createdAt: minutesAgo(12),
  },
  {
    id: 'lead-2',
    name: 'Omar Haddad',
    email: 'omar@example.test',
    phone: null,
    question: 'Vad kostar ett nytt batteri till en Samsung S21?',
    preferredTime: null,
    bookedTime: null,
    bookedAt: null,
    locationId: null,
    reason: 'not_in_facts',
    status: 'new',
    statusChangedAt: null,
    createdAt: minutesAgo(60 * 26),
  },
];

const SETTINGS = {
  enabled: true,
  botName: 'Mobilfixarna',
  greeting: 'Hej! Vad kan jag hjälpa till med?',
  tone: 'friendly',
  language: 'sv',
  allowedOrigins: ['https://mobilfixarna.example'],
  handOffEmail: null,
  visitorCopy: true,
  weeklySummary: true,
  privacyUrl: null,
  serviceLink: null,
  tradeInLink: null,
  productPlatform: null,
  productStore: null,
  color: '#2f6f5e',
  subtitle: '',
  logoUrl: null,
  position: 'right',
  sideMargin: 20,
  bottomMargin: 20,
  launcherLabel: '',
  launcherIcon: 'robot',
  suggestions: [],
  teaserDelay: 0,
  hiddenPaths: [],
  conversationDays: 90,
};

const month = (value: string, numbers: Partial<Record<'answered' | 'conversations' | 'leads' | 'leadsContacted', number>> = {}) => ({
  month: value,
  answered: 0,
  conversations: 0,
  notAnswered: 0,
  handedOff: 0,
  overAllowance: 0,
  leads: 0,
  leadsContacted: 0,
  ...numbers,
});

const BILLING = {
  payments: 'off',
  plan: { key: 'chat', name: 'Chat' },
  state: 'trialing',
  price: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  trialEndsAt: null,
  currency: 'SEK',
  canCheckout: false,
  canChangePlan: false,
  canManage: false,
  plans: [],
  pack: { messages: 1000, amount: 9900 },
  canBuyPack: false,
  packMessagesThisMonth: 0,
};

const ok = (schema: { parse: (value: unknown) => unknown }, value: unknown): FakeRoute => () => ({ body: schema.parse(value) });
const conversations = (total: number) => ({ data: [], meta: { total, page: 1, limit: 1, totalPages: total } });

/** The home's reads; `live` says whether a visitor has written on the website yet */
function homeRoutes({ live, leads = LEADS }: { live: boolean; leads?: ChatLeadListItem[] }): Record<string, FakeRoute> {
  let waiting = leads;
  return {
    'GET /chat/leads': () => ({ body: ChatLeadPageSchema.parse({ data: waiting, meta: { total: waiting.length, page: 1, limit: 5, totalPages: 1 } }) }),
    'PUT /chat/leads/lead-1': () => {
      waiting = waiting.filter((lead) => lead.id !== 'lead-1');
      return { body: ChatLeadResponseSchema.parse({ ...LEADS[0], status: 'contacted', statusChangedAt: minutesAgo(0), statusChangedByName: 'Alva Berg', messages: [] }) };
    },
    'GET /chat/unanswered': ok(ChatUnansweredResponseSchema, {
      questions: 5,
      groups: [
        { count: 3, lastAskedAt: minutesAgo(30), questions: [{ text: 'Lagar ni surfplattor?', askedAt: minutesAgo(30), conversationId: 'c-1' }] },
        { count: 2, lastAskedAt: minutesAgo(90), questions: [{ text: 'Har ni öppet på söndagar?', askedAt: minutesAgo(90), conversationId: 'c-2' }] },
      ],
    }),
    'GET /chat/statistics': ok(ChatStatisticsResponseSchema, {
      allowance: 1000,
      months: [month('2026-12', { answered: live ? 214 : 4, conversations: live ? 61 : 0, leads: 9, leadsContacted: 7 }), month('2026-11')],
    }),
    // No business details yet: an open step on a running home, the current one while setting up
    'GET /business-profile': ok(BusinessProfileResponseSchema, null),
    'GET /locations': ok(ShopLocationListSchema, []),
    'GET /chat/knowledge': ok(ChatKnowledgeSummaryResponseSchema, { total: 12, bySource: { ...Object.fromEntries(CHAT_KNOWLEDGE_SOURCES.map((source) => [source, 0])), chat_service: 8, faq: 4 }, updatedAt: minutesAgo(600) }),
    'GET /chat/settings': ok(ChatSettingsResponseSchema, SETTINGS),
    'GET /chat/conversations': ok(ChatConversationPageSchema, conversations(live ? 61 : 0)),
    'GET /billing': ok(ShopBillingSchema, BILLING),
  };
}

async function open(page: Page, shop: FakeShop, routes: Record<string, FakeRoute>, options: { theme?: 'light' | 'dark'; language?: 'sv' | 'en' } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  const api = await fakeApi(page, shop, routes);
  await page.emulateMedia({ colorScheme: options.theme ?? 'light' });
  await page.context().addCookies([{ name: 'tl_lang', value: options.language ?? 'sv', url: 'http://127.0.0.1:4010' }]);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  return { problems, api };
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).include('#main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('a running chat shows the customers waiting first, and marking one contacted takes it off', async ({ page }) => {
  const { problems, api } = await open(page, ADMIN, homeRoutes({ live: true }));
  const waiting = page.getByRole('region', { name: /Väntar på dig/ });
  await expect(waiting.getByText('Sara Lind')).toBeVisible();
  await expect(waiting.getByText('för 12 minuter sedan')).toBeVisible();
  await expect(waiting.getByText('Vill boka: Fredag efter 15')).toBeVisible();
  await expect(waiting.getByRole('link', { name: 'Ring Sara Lind' })).toHaveAttribute('href', 'tel:0701234567');
  await expect(waiting.getByRole('link', { name: 'Mejla Omar Haddad' })).toHaveAttribute('href', 'mailto:omar@example.test');
  // Omar left no phone number
  await expect(waiting.getByRole('link', { name: 'Ring Omar Haddad' })).toHaveCount(0);

  const unanswered = page.getByRole('region', { name: 'Frågor boten inte kunde svara på' });
  await expect(unanswered.getByText('Lagar ni surfplattor?')).toBeVisible();
  await expect(unanswered.getByText('Ställd 3 gånger')).toBeVisible();
  const monthCard = page.getByRole('region', { name: 'Den här månaden' });
  await expect(monthCard.getByText('214')).toBeVisible();
  // The business details are still missing: an open step beside the month
  await expect(page.getByRole('link', { name: /Lägg till dina företagsuppgifter/ })).toBeVisible();

  await waiting.getByRole('button', { name: 'Markera kontaktad: Sara Lind' }).click();
  await expect(page.getByText('Markerad som kontaktad', { exact: true })).toBeVisible();
  await expect(waiting.getByText('Sara Lind')).toHaveCount(0);
  expect(api.sent.find((call) => call.route === 'PUT /chat/leads/lead-1')?.body).toEqual({ status: 'contacted' });
  expect(problems).toEqual([]);
});

test('before the chat is on the website the home is the setup path, the current step open', async ({ page }) => {
  const { problems } = await open(page, ADMIN, homeRoutes({ live: false }));
  await expect(page.getByRole('heading', { name: 'Få igång din chattbot' })).toBeVisible();
  await expect(page.getByText(/^4 av 7 klara/)).toBeVisible();
  await expect(page.getByText('Namn och hur kunder når dig: boten ger dem vidare.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Gör det här steget' })).toHaveAttribute('href', '/settings');
  await expect(page.getByRole('region', { name: /Väntar på dig/ })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Staff see the customers waiting, not the bot’s setup or numbers', async ({ page }) => {
  const { problems } = await open(page, STAFF, homeRoutes({ live: true }));
  await expect(page.getByRole('region', { name: /Väntar på dig/ }).getByText('Sara Lind')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Den här månaden' })).toHaveCount(0);
  await expect(page.getByText('Få igång din chattbot')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('nobody waiting says so and where new ones arrive', async ({ page }) => {
  await open(page, ADMIN, homeRoutes({ live: true, leads: [] }));
  await expect(page.getByText('Ingen väntar på dig just nu')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Alla förfrågningar' })).toHaveAttribute('href', '/chat/leads');
});

for (const theme of ['light', 'dark'] as const) {
  for (const language of ['sv', 'en'] as const) {
    test(`the home passes axe, running and setting up (${theme}, ${language})`, async ({ page }) => {
      const running = await open(page, ADMIN, homeRoutes({ live: true }), { theme, language });
      await expect(page.getByText('Sara Lind')).toBeVisible();
      await expect(page.locator('html')).toHaveClass(theme);
      await expectNoAxeViolations(page);
      expect(running.problems).toEqual([]);
      page.removeAllListeners('console');
      page.removeAllListeners('pageerror');
      await page.unrouteAll({ behavior: 'ignoreErrors' });

      const settingUp = await open(page, ADMIN, homeRoutes({ live: false }), { theme, language });
      await expect(page.locator('#main ol')).toBeVisible();
      await expectNoAxeViolations(page);
      expect(settingUp.problems).toEqual([]);
    });
  }
}
