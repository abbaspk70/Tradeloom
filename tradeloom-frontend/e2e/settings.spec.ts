import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ApiTokenListSchema,
  ApiTokenSchema,
  BillingRedirectSchema,
  CreatedApiTokenSchema,
  DeleteUnusedStoredImagesResultSchema,
  EmailPreviewSchema,
  EmailTemplateListSchema,
  EmailTemplateSchema,
  SaveEmailTemplateSchema,
  UnusedStoredImagesSchema,
  BusinessProfileSchema,
  ContentGuidelinesSchema,
  SaveBusinessProfileSchema,
  ShopLocationListSchema,
  ShopLocationSchema,
  MessageResponseSchema,
  ShopBillingSchema,
  SuccessResponseSchema,
  TeamInviteSchema,
  TeamMemberSchema,
  TeamSchema,
  UserResponseSchema,
  type ApiToken,
  type BusinessProfile,
  type EmailTemplate,
  type ShopBilling,
  type ShopLocation,
  type TeamInvite,
  type TeamMember,
} from '@tradeloom/contracts';
import { apiErrorBody, fakeApi, type FakeRoute, type FakeShop } from './fake-api';

// Settings, part 1 (docs/design/dashboard-redesign.md → Order, step 4f) against the fake API:
// the tab in the address and grouped beside the page (a list on a phone), Team and Billing for
// admins only, every tab on the new components (Business, Locations and Content guidelines in
// part 2; Emails, Image storage and API tokens in part 3), Staff reading what only admins change,
// and axe in Swedish and English, light and dark.

const ADMIN: FakeShop = { user: { role: 'TENANT_ADMIN', features: ['chat'] } };
const STAFF: FakeShop = { user: { role: 'USER', features: ['chat'], isOwner: false } };

const member = (fields: Partial<TeamMember> & Pick<TeamMember, 'id' | 'firstName' | 'lastName' | 'email' | 'role'>): TeamMember =>
  TeamMemberSchema.parse({ isOwner: false, lastLoginAt: null, createdAt: '2026-12-01T10:00:00.000Z', ...fields });

const MEMBERS: TeamMember[] = [
  member({ id: 'user-e2e', firstName: 'Alva', lastName: 'Berg', email: 'person@example.test', role: 'TENANT_ADMIN', isOwner: true, lastLoginAt: '2026-12-30T08:00:00.000Z' }),
  member({ id: 'member-2', firstName: 'Erik', lastName: 'Holm', email: 'erik@example.test', role: 'USER', lastLoginAt: '2026-12-28T15:00:00.000Z' }),
];

const invite = (fields: Partial<TeamInvite> & Pick<TeamInvite, 'id' | 'firstName' | 'lastName' | 'email' | 'expiresAt'>): TeamInvite =>
  TeamInviteSchema.parse({ role: 'USER', sentAt: '2026-12-29T10:00:00.000Z', invitedByUserId: 'user-e2e', createdAt: '2026-12-29T10:00:00.000Z', ...fields });

const INVITES: TeamInvite[] = [
  invite({ id: 'invite-1', firstName: 'Lisa', lastName: 'Sund', email: 'lisa@example.test', expiresAt: '2099-01-05T10:00:00.000Z' }),
  invite({ id: 'invite-2', firstName: 'Omar', lastName: 'Nilsson', email: 'omar@example.test', expiresAt: '2026-12-20T10:00:00.000Z' }),
];

/** The team API over lists the tests change */
function teamApi() {
  let members = MEMBERS.map((row) => ({ ...row }));
  let invites = INVITES.map((row) => ({ ...row }));
  const routes: Record<string, FakeRoute> = {
    'GET /team': () => ({ body: TeamSchema.parse({ members, invites }) }),
    'POST /team/invites': (body) => {
      const data = body as Pick<TeamInvite, 'firstName' | 'lastName' | 'email' | 'role'>;
      const added = invite({ id: 'invite-3', ...data, expiresAt: '2099-01-07T10:00:00.000Z' });
      invites = [...invites, added];
      return { body: added };
    },
    'PUT /team/members/member-2/role': (body) => {
      members = members.map((row) => (row.id === 'member-2' ? { ...row, role: (body as { role: TeamMember['role'] }).role } : row));
      return { body: members[1] };
    },
    'DELETE /team/members/member-2': () => {
      members = members.filter((row) => row.id !== 'member-2');
      return { body: SuccessResponseSchema.parse({ success: true }) };
    },
    'POST /team/invites/invite-1/resend': () => ({ body: invites[0] }),
    'DELETE /team/invites/invite-1': () => {
      invites = invites.filter((row) => row.id !== 'invite-1');
      return { body: SuccessResponseSchema.parse({ success: true }) };
    },
  };
  return routes;
}

const PLANS: ShopBilling['plans'] = [
  {
    key: 'chat',
    name: 'Chat',
    features: ['chat'],
    monthlyMessages: 1000, chatServices: 200,
    prices: [
      { currency: 'SEK', interval: 'month', amount: 29900 },
      { currency: 'SEK', interval: 'year', amount: 299000 },
    ],
  },
  {
    key: 'chat_pro',
    name: 'Chat Pro',
    features: ['chat', 'catalog'],
    monthlyMessages: 3000, chatServices: 200,
    prices: [
      { currency: 'SEK', interval: 'month', amount: 59900 },
      { currency: 'SEK', interval: 'year', amount: 599000 },
    ],
  },
];

const TRIAL: ShopBilling = ShopBillingSchema.parse({
  payments: 'test',
  plan: { key: 'chat', name: 'Chat' },
  state: 'trialing',
  price: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  trialEndsAt: '2027-01-14T10:00:00.000Z',
  currency: 'SEK',
  canCheckout: true,
  canChangePlan: false,
  canManage: false,
  plans: PLANS,
  pack: { messages: 1000, amount: 9900 },
  canBuyPack: true,
  packMessagesThisMonth: 0,
});

const PAYING: ShopBilling = ShopBillingSchema.parse({
  ...TRIAL,
  state: 'active',
  price: { currency: 'SEK', interval: 'month', amount: 29900 },
  currentPeriodEnd: '2027-01-30T10:00:00.000Z',
  trialEndsAt: null,
  canCheckout: false,
  canChangePlan: true,
  canManage: true,
});

/** Billing answering each read with the next state (the last one stays) */
function billingApi(...states: ShopBilling[]) {
  let reads = 0;
  const routes: Record<string, FakeRoute> = {
    'GET /billing': () => ({ body: states[Math.min(reads++, states.length - 1)] }),
    'POST /billing/checkout': () => ({ body: BillingRedirectSchema.parse({ url: 'https://checkout.stripe.test/pay' }) }),
    'PUT /billing/plan': (body) => {
      const { plan } = body as { plan: string };
      const chosen = PLANS.find((row) => row.key === plan);
      return { body: ShopBillingSchema.parse({ ...PAYING, plan: { key: plan, name: chosen?.name ?? plan }, price: chosen?.prices[0] ?? null }) };
    },
  };
  return routes;
}

const profileApi: Record<string, FakeRoute> = {
  'PUT /auth/profile': (body) =>
    ({
      body: UserResponseSchema.parse({
        id: 'user-e2e',
        email: 'person@example.test',
        firstName: 'Alva',
        lastName: 'Berg',
        role: 'TENANT_ADMIN',
        isOwner: true,
        isActive: true,
        lastLoginAt: null,
        emailVerifiedAt: '2026-12-01T10:00:00.000Z',
        language: null,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-31T10:00:00.000Z',
        tenantId: 'tenant-e2e',
        ...(body as object),
      }),
    }),
  'PUT /auth/password': (body) =>
    (body as { currentPassword: string }).currentPassword === 'right-password'
      ? { body: MessageResponseSchema.parse({ message: 'Password changed' }) }
      : { status: 401, body: apiErrorBody(401, 'wrongCurrentPassword', 'Current password is incorrect') },
  'POST /auth/me/delete': (body) =>
    (body as { password: string }).password === 'right-password'
      ? { body: SuccessResponseSchema.parse({ success: true }) }
      : { status: 400, body: apiErrorBody(400, 'wrongPassword', 'The password is not right') },
  // After a 401 the client refreshes the session once and asks again
  'POST /auth/refresh': () => ({ body: { accessToken: 'e2e-access-2', refreshToken: 'e2e-refresh-2', expiresIn: 900 } }),
};

const PROFILE: BusinessProfile = BusinessProfileSchema.parse({
  id: 'profile-1',
  name: 'Mobilfixarna',
  website: 'https://mobilfixarna.example',
  email: null,
  phone: '08-123 45 67',
  bookingUrl: null,
  locale: 'sv-SE',
  currency: 'SEK',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  tenantId: 'tenant-e2e',
});

const location = (fields: Partial<ShopLocation> & Pick<ShopLocation, 'id' | 'name' | 'position'>): ShopLocation =>
  ShopLocationSchema.parse({
    slug: fields.id,
    street: 'Götgatan 1',
    district: null,
    postalCode: '118 46',
    city: 'Stockholm',
    country: 'SE',
    latitude: null,
    longitude: null,
    phone: null,
    email: null,
    openingHours: {},
    isActive: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    tenantId: 'tenant-e2e',
    ...fields,
  });

const LOCATIONS: ShopLocation[] = [
  location({
    id: 'loc-1',
    name: 'Södermalm',
    position: 1,
    openingHours: {
      monday: [{ opens: '10:00', closes: '18:00' }],
      saturday: [
        { opens: '10:00', closes: '12:00' },
        { opens: '13:00', closes: '16:00' },
      ],
    },
  }),
  location({ id: 'loc-2', name: 'Kungsholmen', position: 0, street: 'Fleminggatan 2', postalCode: '112 26', isActive: false }),
];

/** The shop's own details over values the tests change */
function shopApi(options: { profile?: BusinessProfile | null; locations?: ShopLocation[] } = {}) {
  let profile = options.profile === undefined ? PROFILE : options.profile;
  let locations = (options.locations ?? LOCATIONS).map((row) => ({ ...row }));
  let guidelines = ContentGuidelinesSchema.parse({ text: 'Skriv kort och sakligt.', seoTitleMax: 70, seoDescriptionMax: 160, updatedAt: null });
  const routes: Record<string, FakeRoute> = {
    'GET /business-profile': () => ({ body: profile }),
    'PUT /business-profile': (body) => {
      profile = BusinessProfileSchema.parse({ ...PROFILE, ...SaveBusinessProfileSchema.parse(body), updatedAt: '2026-12-31T10:00:00.000Z' });
      return { body: profile };
    },
    'GET /locations': () => ({ body: ShopLocationListSchema.parse(locations) }),
    'POST /locations': (body) => {
      const added = location({ id: 'loc-3', position: locations.length, ...(body as Partial<ShopLocation> & Pick<ShopLocation, 'name'>) });
      locations = [...locations, added];
      return { body: added };
    },
    'PUT /locations/reorder': (body) => {
      const { ids } = body as { ids: string[] };
      locations = ids.map((id) => locations.find((row) => row.id === id)).filter((row): row is ShopLocation => !!row);
      return { body: ShopLocationListSchema.parse(locations) };
    },
    'PUT /locations/loc-1': (body) => {
      locations = locations.map((row) => (row.id === 'loc-1' ? location({ ...row, ...(body as Partial<ShopLocation>) }) : row));
      return { body: locations.find((row) => row.id === 'loc-1') };
    },
    'DELETE /locations/loc-2': () => {
      locations = locations.filter((row) => row.id !== 'loc-2');
      return { body: SuccessResponseSchema.parse({ success: true }) };
    },
    'GET /business-profile/content-guidelines': () => ({ body: guidelines }),
    'PUT /business-profile/content-guidelines': (body) => {
      guidelines = ContentGuidelinesSchema.parse({ ...(body as object), updatedAt: '2026-12-31T10:00:00.000Z' });
      return { body: guidelines };
    },
  };
  return routes;
}

const EMAILS: EmailTemplate[] = EmailTemplateListSchema.parse([
  { kind: 'trade_in_request_received', subject: 'Vi har tagit emot ärende {number}', body: 'Hej {first_name}!\n\nTack för din förfrågan.', isDefault: true, updatedAt: null },
  { kind: 'chat_lead_received', subject: 'Tack, {lead_name}', body: 'Vi hör av oss snart.', isDefault: false, updatedAt: '2026-12-20T09:00:00.000Z' },
]);

/** The email texts over a list the tests change */
function emailApi() {
  let emails = EMAILS.map((row) => ({ ...row }));
  const saved = (kind: string, row: Partial<EmailTemplate>) => {
    emails = emails.map((current) => (current.kind === kind ? EmailTemplateSchema.parse({ ...current, ...row }) : current));
    return { body: emails.find((current) => current.kind === kind) };
  };
  const routes: Record<string, FakeRoute> = {
    'GET /email-templates': () => ({ body: emails }),
    'PUT /email-templates/trade_in_request_received': (body) =>
      saved('trade_in_request_received', { ...SaveEmailTemplateSchema.parse(body), isDefault: false, updatedAt: '2026-12-31T10:00:00.000Z' }),
    'DELETE /email-templates/chat_lead_received': () => saved('chat_lead_received', { subject: 'Tack för din förfrågan', body: 'Standard.', isDefault: true, updatedAt: null }),
    'POST /email-templates/trade_in_request_received/preview': (body) => {
      const { subject } = SaveEmailTemplateSchema.parse(body);
      return { body: EmailPreviewSchema.parse({ subject: subject.replace('{number}', '1001'), html: '<body style="background:#f5f5f5"><p>Hej Anna!</p></body>', text: 'Hej Anna!' }) };
    },
  };
  return routes;
}

const IMAGE_HOST = 'https://images.example.test';
const UNUSED = UnusedStoredImagesSchema.parse({
  images: [
    { publicId: 'tenant-e2e/old-banner', url: `${IMAGE_HOST}/old-banner.png`, createdAt: '2026-12-01T10:00:00.000Z', bytes: 204_800 },
    { publicId: 'tenant-e2e/cancelled-upload', url: `${IMAGE_HOST}/cancelled-upload.png`, createdAt: '2026-12-10T10:00:00.000Z', bytes: 51_200 },
  ],
  inUse: 12,
  recent: 1,
});

/** The unused images: a delete removes the chosen ones */
function imageApi(report = UNUSED) {
  let images = report.images;
  const routes: Record<string, FakeRoute> = {
    'GET /images/unused': () => ({ body: UnusedStoredImagesSchema.parse({ ...report, images }) }),
    'POST /images/unused/delete': (body) => {
      const { publicIds } = body as { publicIds: string[] };
      images = images.filter((image) => !publicIds.includes(image.publicId));
      return { body: DeleteUnusedStoredImagesResultSchema.parse({ deleted: publicIds.length, skipped: 0, failed: [] }) };
    },
  };
  return routes;
}

const apiToken = (fields: Partial<ApiToken> & Pick<ApiToken, 'id' | 'name'>): ApiToken =>
  ApiTokenSchema.parse({
    prefix: `tl_pat_${fields.id}`,
    scopes: ['content:read'],
    expiresAt: '2099-01-30T10:00:00.000Z',
    lastUsedAt: null,
    revokedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    tenantId: 'tenant-e2e',
    userId: 'user-e2e',
    oauthClientId: null,
    refreshExpiresAt: null,
    ...fields,
  });

const TOKENS: ApiToken[] = [
  apiToken({ id: 'tok1', name: 'Innehållsassistenten', scopes: ['content:read', 'chat:draft'], lastUsedAt: '2026-12-30T10:00:00.000Z' }),
  apiToken({ id: 'tok2', name: 'Gammal dator', expiresAt: '2026-12-01T10:00:00.000Z' }),
];

/** The tokens: the shop's (admins) and the person's own (mine) */
function tokenApi(tokens = TOKENS) {
  let list = tokens.map((row) => ({ ...row }));
  const revoke = (id: string) => {
    list = list.map((row) => (row.id === id ? { ...row, revokedAt: '2026-12-31T10:00:00.000Z' } : row));
    return { body: SuccessResponseSchema.parse({ success: true }) };
  };
  const routes: Record<string, FakeRoute> = {
    'GET /auth/api-tokens': () => ({ body: ApiTokenListSchema.parse(list) }),
    'GET /auth/api-tokens/mine': () => ({ body: ApiTokenListSchema.parse(list) }),
    'POST /auth/api-tokens': (body) => {
      const data = body as Pick<ApiToken, 'name' | 'scopes'>;
      const created = apiToken({ id: 'tok3', name: data.name, scopes: data.scopes });
      list = [created, ...list];
      return { body: CreatedApiTokenSchema.parse({ token: 'tl_pat_tok3_secret-value', apiToken: created }) };
    },
    'DELETE /auth/api-tokens/tok1': () => revoke('tok1'),
    'DELETE /auth/api-tokens/mine/tok1': () => revoke('tok1'),
  };
  return routes;
}

async function open(page: Page, path: string, options: { shop?: FakeShop; routes?: Record<string, FakeRoute>; language?: 'sv' | 'en'; theme?: 'light' | 'dark' } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() !== 'error' || message.text().startsWith('Failed to load resource')) return;
    // The fake API's init script runs in every frame, and the email preview's frame runs no
    // script at all (sandbox=""), so the browser says it refused it: the sandbox working
    if (message.text().startsWith("Blocked script execution in 'about:srcdoc'")) return;
    problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  const api = await fakeApi(page, options.shop ?? ADMIN, {
    ...profileApi,
    ...shopApi(),
    ...teamApi(),
    ...billingApi(TRIAL),
    ...emailApi(),
    ...imageApi(),
    ...tokenApi(),
    ...options.routes,
  });
  // The image storage's thumbnails, without the network
  await page.route(`${IMAGE_HOST}/**`, (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>' }));
  await page.emulateMedia({ colorScheme: options.theme ?? 'light' });
  await page.context().addCookies([{ name: 'tl_lang', value: options.language ?? 'sv', url: 'http://127.0.0.1:4010' }]);
  await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  return { problems, sent: api.sent };
}

async function expectNoAxeViolations(page: Page, include = '#main') {
  const { violations } = await new AxeBuilder({ page }).include(include).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

/** Opens a tab: from the list beside the page on a computer, from the section list on a phone */
async function chooseTab(page: Page, isMobile: boolean, name: string) {
  if (isMobile) {
    await page.getByRole('combobox', { name: 'Del' }).click();
    await page.getByRole('option', { name, exact: true }).click();
  } else {
    await page.getByRole('navigation', { name: 'Inställningarnas delar' }).getByRole('tab', { name, exact: true }).click();
  }
}

const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
const visible = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true });

test('the tab is in the address, the groups beside the page, and a tab keeps its unsaved changes', async ({ page, isMobile }) => {
  const { problems } = await open(page, '/settings?tab=profile');
  await expect(page.getByRole('heading', { name: 'Din profil' })).toBeVisible();
  if (!isMobile) {
    const nav = page.getByRole('navigation', { name: 'Inställningarnas delar' });
    await expect(nav.getByRole('tablist', { name: 'Ditt företag' }).getByRole('tab')).toHaveText([
      'Företagsprofil',
      'Platser',
      'E-postmallar',
      'Riktlinjer för innehåll',
      'Bildlagring',
      'Team',
      'Abonnemang',
    ]);
    await expect(nav.getByRole('tablist', { name: 'Ditt konto' }).getByRole('tab')).toHaveText(['Profil', 'Säkerhet', 'API-nycklar']);
    await expect(nav.getByRole('tab', { name: 'Profil', exact: true })).toHaveAttribute('aria-selected', 'true');
  }

  await page.getByLabel('Förnamn').fill('Alvina');
  await expect(page.getByText('Du har ändringar som inte är sparade.')).toBeVisible();
  await chooseTab(page, isMobile, 'Team');
  await expect(page).toHaveURL(/\/settings\?tab=team$/);
  await expect(page.getByRole('heading', { name: 'Team', exact: true })).toBeVisible();
  await chooseTab(page, isMobile, 'Profil');
  await expect(page.getByLabel('Förnamn')).toHaveValue('Alvina');
  expect(problems).toEqual([]);
});

test('Staff have no Team or Billing: the address opens Business instead', async ({ page, isMobile }) => {
  await open(page, '/settings?tab=billing', { shop: STAFF });
  await expect(page.getByRole('heading', { name: 'Abonnemang' })).toHaveCount(0);
  if (isMobile) {
    await page.getByRole('combobox', { name: 'Del' }).click();
    await expect(page.getByRole('option')).toHaveText(['Företagsprofil', 'Platser', 'E-postmallar', 'Riktlinjer för innehåll', 'Bildlagring', 'Profil', 'Säkerhet', 'Anslutna appar']);
  } else {
    const nav = page.getByRole('navigation', { name: 'Inställningarnas delar' });
    await expect(nav.getByRole('tab', { name: 'Företagsprofil' })).toHaveAttribute('aria-selected', 'true');
    await expect(nav.getByRole('tab', { name: 'Team' })).toHaveCount(0);
    await expect(nav.getByRole('tab', { name: 'Anslutna appar' })).toBeVisible();
  }
});

test('Profile saves the name, and the menu shows it', async ({ page }) => {
  const { sent } = await open(page, '/settings?tab=profile');
  await page.getByLabel('E-postadress').fill('inte en adress');
  await page.getByRole('button', { name: 'Spara' }).click();
  await expect(page.getByLabel('E-postadress')).toHaveAttribute('aria-invalid', 'true');
  expect(sent.filter((request) => request.route === 'PUT /auth/profile')).toEqual([]);

  await page.getByLabel('E-postadress').fill('person@example.test');
  await page.getByLabel('Förnamn').fill('Alvina');
  await page.getByRole('button', { name: 'Spara' }).click();
  await expect(toast(page, 'Din profil är sparad.')).toBeVisible();
  expect(sent.find((request) => request.route === 'PUT /auth/profile')?.body).toEqual({ firstName: 'Alvina', lastName: 'Berg', email: 'person@example.test' });
  await expect(page.getByText('Du har ändringar som inte är sparade.')).toHaveCount(0);
});

test('the owner cannot delete their account here; Staff can, with their password', async ({ page }) => {
  await open(page, '/settings?tab=profile');
  await expect(page.getByText('Du registrerade företaget, så ditt konto försvinner tillsammans med företaget.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ta bort mitt konto' })).toHaveCount(0);

  await page.context().clearCookies();
  const other = await page.context().newPage();
  await open(other, '/settings?tab=profile', { shop: STAFF });
  await other.getByRole('button', { name: 'Ta bort mitt konto' }).click();
  const question = other.getByRole('alertdialog', { name: 'Ta bort ditt konto?' });
  await question.getByLabel('Lösenord').fill('wrong');
  await question.getByRole('button', { name: 'Ta bort mitt konto för gott' }).click();
  await expect(question.getByText('Lösenordet är fel')).toBeVisible();
  await question.getByLabel('Lösenord').fill('right-password');
  await question.getByRole('button', { name: 'Ta bort mitt konto för gott' }).click();
  await expect(other).toHaveURL(/\/login$/);
});

test('Security checks the new password, shows a wrong current one and keeps the session', async ({ page }) => {
  const { sent } = await open(page, '/settings?tab=security');
  await page.getByRole('button', { name: 'Byt lösenord' }).click();
  await expect(page.getByText('Skriv ditt lösenord')).toBeVisible();
  await page.getByLabel('Nuvarande lösenord').fill('wrong');
  await page.getByLabel('Nytt lösenord', { exact: true }).fill('a-long-new-password');
  await page.getByLabel('Nytt lösenord igen').fill('another-password');
  await page.getByRole('button', { name: 'Byt lösenord' }).click();
  await expect(page.getByText('Lösenorden är inte likadana')).toBeVisible();
  expect(sent.filter((request) => request.route === 'PUT /auth/password')).toEqual([]);

  await page.getByLabel('Nytt lösenord igen').fill('a-long-new-password');
  await page.getByRole('button', { name: 'Byt lösenord' }).click();
  await expect(page.getByText('Det nuvarande lösenordet är fel')).toBeVisible();
  await expect(page).toHaveURL(/\/settings\?tab=security$/);

  await page.getByLabel('Nuvarande lösenord').fill('right-password');
  await page.getByRole('button', { name: 'Byt lösenord' }).click();
  await expect(toast(page, 'Ditt lösenord är bytt.')).toBeVisible();
  await expect(page.getByLabel('Nuvarande lösenord')).toHaveValue('');
  expect(sent.filter((request) => request.route === 'PUT /auth/password').at(-1)?.body).toEqual({ currentPassword: 'right-password', newPassword: 'a-long-new-password' });
});

test('Team: invite, change a role, remove, send again and cancel an invitation', async ({ page }) => {
  const { problems, sent } = await open(page, '/settings?tab=team');
  await expect(page.getByText('Ägare (Administratör)')).toBeVisible();
  await expect(page.getByText('Utgången')).toBeVisible();

  await page.getByRole('button', { name: 'Bjud in' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bjud in en teammedlem' });
  await dialog.getByLabel('Förnamn').fill('Maja');
  await dialog.getByLabel('Efternamn').fill('Lund');
  await dialog.getByLabel('E-postadress').fill('maja@example.test');
  await dialog.getByRole('radio', { name: /Administratör/ }).check();
  await dialog.getByRole('button', { name: 'Skicka inbjudan' }).click();
  await expect(toast(page, 'Inbjudan skickad till maja@example.test. Länken fungerar i 7 dagar.')).toBeVisible();
  expect(sent.find((request) => request.route === 'POST /team/invites')?.body).toEqual({ firstName: 'Maja', lastName: 'Lund', email: 'maja@example.test', role: 'TENANT_ADMIN' });
  await expect(page.getByText('Maja Lund')).toBeVisible();

  await page.getByRole('combobox', { name: 'Roll för Erik Holm' }).click();
  await page.getByRole('option', { name: 'Administratör' }).click();
  await expect(toast(page, 'Erik är nu Administratör.')).toBeVisible();

  await visible(page, 'Skicka igen till lisa@example.test').click();
  await expect(toast(page, 'Inbjudan skickades igen till lisa@example.test.')).toBeVisible();

  await visible(page, 'Avbryt inbjudan till lisa@example.test').click();
  await page.getByRole('alertdialog', { name: 'Avbryta inbjudan?' }).getByRole('button', { name: 'Avbryt', exact: true }).last().click();
  await expect(toast(page, 'Inbjudan avbröts.')).toBeVisible();
  await expect(page.locator('#main table').getByText('Lisa Sund')).toHaveCount(0);

  await visible(page, 'Ta bort Erik Holm').click();
  const question = page.getByRole('alertdialog', { name: 'Ta bort personen?' });
  await expect(question.getByText('Ta bort Erik Holm? Personen loggas ut direkt')).toBeVisible();
  await question.getByRole('button', { name: 'Ta bort' }).click();
  await expect(toast(page, 'Erik Holm togs bort.')).toBeVisible();
  await expect(page.locator('#main table').getByText('Erik Holm')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Billing in a trial: choosing a plan goes to Stripe Checkout', async ({ page }) => {
  const { sent } = await open(page, '/settings?tab=billing');
  await expect(page.getByText('Testläge', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'Per år' }).click();
  await page.route('https://checkout.stripe.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Stripe</title>' }));
  await page.getByRole('button', { name: 'Välj Chat Pro' }).click();
  await expect(page).toHaveURL('https://checkout.stripe.test/pay');
  expect(sent.find((request) => request.route === 'POST /billing/checkout')?.body).toEqual({ plan: 'chat_pro', interval: 'year' });
});

test('Billing back from Stripe reads again until the payment is confirmed', async ({ page }) => {
  await open(page, '/settings?tab=billing&checkout=done', { routes: billingApi(TRIAL, TRIAL, PAYING) });
  await expect(page.getByText('Tack! Stripe bekräftar din betalning…')).toBeVisible();
  await expect(page.getByText('Din betalning är bekräftad.')).toBeVisible({ timeout: 10_000 });
});

test('Billing for a paying shop asks before switching plan', async ({ page }) => {
  const { sent } = await open(page, '/settings?tab=billing', { routes: billingApi(PAYING) });
  await expect(page.getByRole('button', { name: 'Hantera betalning' })).toBeVisible();
  await page.getByRole('button', { name: 'Byt Chat Pro' }).click();
  const question = page.getByRole('alertdialog', { name: 'Byt paket' });
  await expect(question.getByText(/Byta från Chat till Chat Pro/)).toBeVisible();
  await question.getByRole('button', { name: 'Avbryt' }).click();
  expect(sent.filter((request) => request.route === 'PUT /billing/plan')).toEqual([]);

  await page.getByRole('button', { name: 'Byt Chat Pro' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Byt paket' }).click();
  await expect(toast(page, 'Ditt paket är nu Chat Pro.')).toBeVisible();
  expect(sent.find((request) => request.route === 'PUT /billing/plan')?.body).toEqual({ plan: 'chat_pro', interval: 'month' });
});

test('Business saves the profile, an emptied field cleared, and shows the contract’s problems at their fields', async ({ page }) => {
  const { sent, problems } = await open(page, '/settings?tab=business');
  await expect(page.getByLabel('Företagets namn')).toHaveValue('Mobilfixarna');
  await page.getByLabel('Valuta för alla priser').fill('kr');
  await page.getByLabel('Webbplats').fill('mobilfixarna.example');
  await page.getByRole('button', { name: 'Spara' }).click();
  await expect(page.getByText('En valutakod med tre bokstäver, t.ex. SEK')).toBeVisible();
  await expect(page.getByLabel('Webbplats')).toHaveAttribute('aria-invalid', 'true');
  expect(sent.filter((request) => request.route === 'PUT /business-profile')).toEqual([]);

  await page.getByLabel('Valuta för alla priser').fill('eur');
  await page.getByLabel('Webbplats').fill('');
  await page.getByRole('combobox', { name: 'Språk i webbutikens texter' }).click();
  await page.getByRole('option', { name: 'English' }).click();
  await expect(page.getByText('Du har ändringar som inte är sparade.')).toBeVisible();
  await page.getByRole('button', { name: 'Spara' }).click();
  await expect(toast(page, 'Företagsprofilen är sparad.')).toBeVisible();
  expect(sent.find((request) => request.route === 'PUT /business-profile')?.body).toEqual({
    name: 'Mobilfixarna',
    website: null,
    email: null,
    phone: '08-123 45 67',
    bookingUrl: null,
    locale: 'en-GB',
    currency: 'eur',
  });
  await expect(page.getByLabel('Valuta för alla priser')).toHaveValue('EUR');
  await expect(page.getByText('Du har ändringar som inte är sparade.')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Staff read the shop’s settings without changing them', async ({ page }) => {
  await open(page, '/settings?tab=business', { shop: STAFF });
  await expect(page.getByLabel('Företagets namn')).toBeDisabled();
  await expect(page.getByText('Bara administratörer kan ändra företagsprofilen.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spara' })).toHaveCount(0);

  await page.goto('/settings?tab=locations');
  await expect(page.getByText('Södermalm')).toBeVisible();
  await expect(page.getByText('Bara administratörer kan ändra platserna.')).toBeVisible();
  await expect(page.locator('#main').getByRole('button', { name: /Redigera|Ta bort|Lägg till|Flytta/ })).toHaveCount(0);

  await page.goto('/settings?tab=content-guidelines');
  await expect(page.getByLabel('Riktlinjer', { exact: true })).toBeDisabled();
  await expect(page.getByText('Bara administratörer kan ändra riktlinjerna.')).toBeVisible();
});

test('Locations: the list with hours, move, edit a day, add and remove', async ({ page }) => {
  const { sent, problems } = await open(page, '/settings?tab=locations');
  const rows = page.locator('#main li');
  await expect(rows.first()).toContainText('Södermalm');
  await expect(rows.first()).toContainText('mån 10:00–18:00 · lör 10:00–12:00, 13:00–16:00');
  await expect(rows.nth(1)).toContainText('Inaktiv');
  await expect(rows.nth(1)).toContainText('Inga öppettider');

  await page.getByRole('button', { name: 'Flytta Södermalm nedåt' }).filter({ visible: true }).click();
  await expect(rows.first()).toContainText('Kungsholmen');
  expect(sent.find((request) => request.route === 'PUT /locations/reorder')?.body).toEqual({ ids: ['loc-2', 'loc-1'] });

  await page.getByRole('button', { name: 'Redigera Södermalm' }).click();
  const sheet = page.getByRole('dialog', { name: 'Redigera platsen' });
  await expect(sheet.getByText('+1 period till, behålls som den är')).toBeVisible();
  await sheet.getByLabel('Måndag stänger').fill('09:00');
  await sheet.getByRole('checkbox', { name: 'Söndag' }).click();
  await sheet.getByRole('button', { name: 'Spara' }).click();
  await expect(sheet.getByText('A period closes after it opens').or(sheet.getByText('En period stänger efter att den öppnar'))).toBeVisible();
  expect(sent.filter((request) => request.route === 'PUT /locations/loc-1')).toEqual([]);

  await sheet.getByLabel('Måndag stänger').fill('19:00');
  await sheet.getByRole('button', { name: 'Spara' }).click();
  await expect(toast(page, 'Platsen är sparad.')).toBeVisible();
  const saved = sent.find((request) => request.route === 'PUT /locations/loc-1')?.body as { openingHours: Record<string, unknown> };
  expect(saved.openingHours).toMatchObject({
    monday: [{ opens: '10:00', closes: '19:00' }],
    saturday: [
      { opens: '10:00', closes: '12:00' },
      { opens: '13:00', closes: '16:00' },
    ],
    sunday: [{ opens: '10:00', closes: '18:00' }],
    tuesday: [],
  });
  await expect(page.locator('#main li').filter({ hasText: 'Södermalm' })).toContainText('mån 10:00–19:00');

  await page.getByRole('button', { name: 'Lägg till plats' }).click();
  const add = page.getByRole('dialog', { name: 'Lägg till plats' });
  await add.getByRole('button', { name: 'Spara' }).click();
  await expect(add.locator('[aria-invalid=true]')).toHaveCount(4);
  await add.getByLabel('Namn', { exact: true }).fill('Vasastan');
  await add.getByLabel('Gatuadress').fill('Odengatan 3');
  await add.getByLabel('Postnummer').fill('113 22');
  await add.getByLabel('Ort', { exact: true }).fill('Stockholm');
  await add.getByLabel('Latitud').fill('59,34');
  await add.getByRole('button', { name: 'Spara' }).click();
  // The first save's toast may still show
  await expect(toast(page, 'Platsen är sparad.').first()).toBeVisible();
  await expect(add).toHaveCount(0);
  expect(sent.find((request) => request.route === 'POST /locations')?.body).toMatchObject({ name: 'Vasastan', country: 'SE', latitude: 59.34, isActive: true });

  await page.getByRole('button', { name: 'Ta bort Kungsholmen' }).click();
  const question = page.getByRole('alertdialog', { name: 'Ta bort platsen?' });
  await expect(question.getByText('Förfrågningar som valde platsen finns kvar, utan plats.', { exact: false })).toBeVisible();
  await question.getByRole('button', { name: 'Ta bort' }).click();
  await expect(toast(page, 'Kungsholmen togs bort.')).toBeVisible();
  await expect(page.locator('#main li').filter({ hasText: 'Kungsholmen' })).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('Locations: none yet offers to add one', async ({ page }) => {
  await open(page, '/settings?tab=locations', { routes: shopApi({ locations: [] }) });
  await expect(page.getByText('Inga platser än')).toBeVisible();
  await page.getByRole('button', { name: 'Lägg till plats' }).click();
  await expect(page.getByRole('dialog', { name: 'Lägg till plats' })).toBeVisible();
});

test('Content guidelines: counts the characters, checks the limits, saves numbers', async ({ page }) => {
  const { sent } = await open(page, '/settings?tab=content-guidelines');
  await expect(page.getByText('23 / 20 000 tecken · inte sparade än')).toBeVisible();
  await page.getByLabel('SEO-titel, högst antal tecken').fill('5');
  await page.getByRole('button', { name: 'Spara riktlinjerna' }).click();
  await expect(page.getByLabel('SEO-titel, högst antal tecken')).toHaveAttribute('aria-invalid', 'true');
  expect(sent.filter((request) => request.route === 'PUT /business-profile/content-guidelines')).toEqual([]);

  await page.getByLabel('SEO-titel, högst antal tecken').fill('60');
  await page.getByLabel('Riktlinjer', { exact: true }).fill('Skriv kort.');
  await page.getByRole('button', { name: 'Spara riktlinjerna' }).click();
  await expect(toast(page, 'Riktlinjerna är sparade.')).toBeVisible();
  expect(sent.find((request) => request.route === 'PUT /business-profile/content-guidelines')?.body).toEqual({ text: 'Skriv kort.', seoTitleMax: 60, seoDescriptionMax: 160 });
  await expect(page.getByText('11 / 20 000 tecken · sparade', { exact: false })).toBeVisible();
});

test('Emails: choose an email, add a placeholder at the cursor, refuse an unknown one, save and preview', async ({ page }) => {
  const { sent, problems } = await open(page, '/settings?tab=emails');
  const body = page.getByLabel('Text', { exact: true });
  await expect(page.getByLabel('Ämne')).toHaveValue('Vi har tagit emot ärende {number}');
  await expect(page.locator('#main').getByText('Standardtext', { exact: true })).toBeVisible();
  await expect(page.getByText('Ärendenumret, t.ex. 1001')).toBeVisible();

  await body.fill('Hej !');
  await body.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(4, 4));
  await page.getByRole('button', { name: 'Lägg till {first_name} i texten' }).click();
  await expect(body).toHaveValue('Hej {first_name}!');
  await expect(page.getByText('Ändringar som inte är sparade.')).toBeVisible();

  await body.fill('Hej {lead_name}');
  await expect(page.getByText('Det här mejlet har inte {lead_name}; det kan inte sparas så här.')).toBeVisible();
  await page.getByRole('button', { name: 'Spara', exact: true }).click();
  expect(sent.some((request) => request.route.startsWith('PUT /email-templates'))).toBe(false);

  await body.fill('Hej {first_name}, tack!');
  await page.getByRole('button', { name: 'Förhandsvisa' }).click();
  await expect(page.getByText('Vi har tagit emot ärende 1001')).toBeVisible();
  // Read from its attribute: a script looking inside the sandboxed frame would be refused
  await expect(page.locator('iframe[title="Förhandsvisning av mejlet"]')).toHaveAttribute('srcdoc', /Hej Anna!/);

  await page.getByRole('button', { name: 'Spara', exact: true }).click();
  await expect(toast(page, 'Texten är sparad; nästa mejl använder den')).toBeVisible();
  expect(sent.find((request) => request.route === 'PUT /email-templates/trade_in_request_received')?.body).toEqual({
    subject: 'Vi har tagit emot ärende {number}',
    body: 'Hej {first_name}, tack!',
  });
  await expect(page.locator('#main').getByText('Egen text', { exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test('Emails: leaving unsaved changes and going back to the default text both ask first', async ({ page }) => {
  const { sent } = await open(page, '/settings?tab=emails');
  await page.getByLabel('Ämne').fill('Ändrat ämne');
  await page.getByRole('combobox', { name: 'Mejl' }).click();
  await page.getByRole('option', { name: 'Chatt: bekräftelse till besökaren' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question.getByRole('heading', { name: 'Lämna det här mejlet?' })).toBeVisible();
  await question.getByRole('button', { name: 'Stanna kvar' }).click();
  await expect(page.getByLabel('Ämne')).toHaveValue('Ändrat ämne');

  await page.getByRole('combobox', { name: 'Mejl' }).click();
  await page.getByRole('option', { name: 'Chatt: bekräftelse till besökaren' }).click();
  await question.getByRole('button', { name: 'Lämna utan att spara' }).click();
  await expect(page.getByLabel('Ämne')).toHaveValue('Tack, {lead_name}');

  await page.getByRole('button', { name: 'Återställ standardtexten' }).click();
  await expect(question.getByRole('heading', { name: 'Använda standardtexten?' })).toBeVisible();
  await question.getByRole('button', { name: 'Återställ standardtexten' }).click();
  await expect(toast(page, 'Tillbaka till standardtexten')).toBeVisible();
  expect(sent.some((request) => request.route === 'DELETE /email-templates/chat_lead_received')).toBe(true);
  await expect(page.getByLabel('Ämne')).toHaveValue('Tack för din förfrågan');
  await expect(page.getByRole('button', { name: 'Återställ standardtexten' })).toHaveCount(0);
});

test('Image storage: select images and delete them after a question', async ({ page }) => {
  const { sent, problems } = await open(page, '/settings?tab=images');
  await expect(page.getByRole('link', { name: 'old-banner' })).toBeVisible();
  await expect(page.getByText('2 oanvända, 12 används, 1 från det senaste dygnet visas inte än')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Välj old-banner' }).click();
  await page.getByRole('button', { name: 'Ta bort 1 (200 kB)' }).click();
  const question = page.getByRole('alertdialog');
  await expect(question.getByText('1 bild tas bort från din bildlagring.', { exact: false })).toBeVisible();
  await question.getByRole('button', { name: 'Ta bort 1 bild' }).click();
  await expect(toast(page, '1 bild borttagen')).toBeVisible();
  expect(sent.find((request) => request.route === 'POST /images/unused/delete')?.body).toEqual({ publicIds: ['tenant-e2e/old-banner'] });
  await expect(page.getByRole('link', { name: 'old-banner' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ta bort valda' })).toBeDisabled();
  expect(problems).toEqual([]);
});

test('Image storage: none unused says how many are in use', async ({ page }) => {
  await open(page, '/settings?tab=images', { routes: imageApi(UnusedStoredImagesSchema.parse({ images: [], inUse: 12, recent: 0 })) });
  await expect(page.getByText('Inga oanvända bilder')).toBeVisible();
  await expect(page.getByText('12 sparade bilder används.')).toBeVisible();
});

test('API tokens: the state as a badge, a new token shown once with Copy, revoke after a question', async ({ page, context, isMobile }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { sent, problems } = await open(page, '/settings?tab=api-tokens');
  const table = page.locator('#main table');
  await expect(table.getByText('Innehållsassistenten')).toBeVisible();
  await expect(table.getByText('Aktiv', { exact: true })).toBeVisible();
  await expect(table.getByText('Utgången', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Ny nyckel' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Upphör efter (dagar)').fill('120');
  await dialog.getByRole('button', { name: 'Skapa nyckel' }).click();
  await expect(dialog.getByLabel('Namn')).toHaveAttribute('aria-invalid', 'true');
  expect(sent.some((request) => request.route === 'POST /auth/api-tokens')).toBe(false);
  await dialog.getByLabel('Namn').fill('Min dator');
  await dialog.getByLabel('Upphör efter (dagar)').fill('14');
  await dialog.getByRole('button', { name: 'Skapa nyckel' }).click();
  await expect(dialog.getByRole('heading', { name: 'Din nya nyckel' })).toBeVisible();
  await expect(dialog.getByLabel('Nyckel')).toHaveValue('tl_pat_tok3_secret-value');
  expect(sent.find((request) => request.route === 'POST /auth/api-tokens')?.body).toEqual({ name: 'Min dator', scopes: ['content:read'], expiresInDays: 14 });
  await dialog.getByRole('button', { name: 'Kopiera' }).click();
  await expect(toast(page, 'Nyckeln kopierades')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('tl_pat_tok3_secret-value');
  await dialog.getByRole('button', { name: 'Klar' }).click();
  await expect(table.getByText('Min dator')).toBeVisible();

  await visible(page, 'Återkalla Innehållsassistenten').click();
  const question = page.getByRole('alertdialog');
  await expect(question.getByText('Program som använder ”Innehållsassistenten” slutar fungera direkt.', { exact: false })).toBeVisible();
  await question.getByRole('button', { name: 'Återkalla' }).click();
  await expect(toast(page, 'Innehållsassistenten återkallad').first()).toBeVisible();
  expect(sent.some((request) => request.route === 'DELETE /auth/api-tokens/tok1')).toBe(true);
  await expect(table.getByText('Återkallad', { exact: true })).toBeVisible();
  if (isMobile) await expect(table.getByText('Upphör 2099-01-30', { exact: false }).first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('Staff: the emails read-only with Preview, the images without Delete, their own connected apps', async ({ page }) => {
  const { sent } = await open(page, '/settings?tab=emails', { shop: STAFF });
  await expect(page.getByLabel('Ämne')).toBeDisabled();
  await expect(page.getByText('Bara administratörer kan ändra e-posttexterna.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spara', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Lägg till \{/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Förhandsvisa' }).click();
  await expect(page.getByText('Vi har tagit emot ärende 1001')).toBeVisible();

  await page.goto('/settings?tab=images');
  await expect(page.getByRole('link', { name: 'old-banner' })).toBeVisible();
  await expect(page.locator('#main').getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByText('Bara administratörer kan ta bort bilder.')).toBeVisible();

  await page.goto('/settings?tab=api-tokens');
  await expect(page.getByRole('heading', { name: 'Anslutna appar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ny nyckel' })).toHaveCount(0);
  await visible(page, 'Återkalla Innehållsassistenten').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Återkalla' }).click();
  await expect(toast(page, 'Innehållsassistenten återkallad').first()).toBeVisible();
  expect(sent.some((request) => request.route === 'DELETE /auth/api-tokens/mine/tok1')).toBe(true);
});

test('Settings follows a dark device', async ({ page }) => {
  await open(page, '/settings?tab=business', { theme: 'dark' });
  await expect(page.locator('html')).toHaveClass('dark');
});

for (const language of ['sv', 'en'] as const) {
  test(`the new token dialog passes axe, ${language}`, async ({ page }) => {
    const { problems } = await open(page, '/settings?tab=api-tokens', { language });
    await page.getByRole('button', { name: language === 'sv' ? 'Ny nyckel' : 'New token' }).click();
    await expect(page.getByRole('dialog').getByRole('checkbox').first()).toBeVisible();
    await page.waitForTimeout(400);
    await expectNoAxeViolations(page, '[role=dialog]');
    expect(problems).toEqual([]);
  });
}

for (const language of ['sv', 'en'] as const) {
  test(`the location form passes axe, ${language}`, async ({ page }) => {
    const { problems } = await open(page, '/settings?tab=locations', { language });
    await page.locator('#main li').first().getByRole('button').filter({ visible: true }).filter({ hasText: language === 'sv' ? 'Redigera' : 'Edit' }).click();
    await expect(page.getByRole('dialog').getByRole('checkbox').first()).toBeVisible();
    await page.waitForTimeout(400);
    await expectNoAxeViolations(page, '[role=dialog]');
    expect(problems).toEqual([]);
  });
}

const AXE_RUNS = [
  { language: 'sv', theme: 'light' },
  { language: 'en', theme: 'light' },
  { language: 'sv', theme: 'dark' },
] as const;

for (const { language, theme } of AXE_RUNS) {
  for (const tab of ['business', 'locations', 'emails', 'content-guidelines', 'images', 'profile', 'security', 'team', 'billing', 'api-tokens'] as const) {
    test(`Settings → ${tab} passes axe, ${language}, ${theme}`, async ({ page }) => {
      const { problems } = await open(page, `/settings?tab=${tab}`, { language, theme, routes: tab === 'billing' ? billingApi(PAYING) : {} });
      await expect(page.locator('#main [role=tabpanel]:not([hidden]) [data-slot=card]').first()).toBeVisible();
      await expect(page.locator('#main [aria-hidden=true][data-slot=skeleton]')).toHaveCount(0);
      await expectNoAxeViolations(page);
      expect(problems).toEqual([]);
    });
  }
}
