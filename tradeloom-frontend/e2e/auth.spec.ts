import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { apiErrorBody, fakeApi, type FakeRoute } from './fake-api';

// The pages before sign-in (docs/design/dashboard-redesign.md → Order, step 4): every page in
// light and dark, Swedish and English, checked with axe and without console errors; the
// forms' errors under their fields; signup's three steps and what it sends.

const THEMES = ['light', 'dark'] as const;
const LANGUAGES = ['sv', 'en'] as const;
// Without a token the link pages show their notice, which is what a stale link shows
const PAGES = ['/login', '/signup', '/forgot-password', '/reset-password', '/verify-email', '/accept-invite'] as const;

async function open(page: Page, path: string, options: { theme?: 'light' | 'dark'; language?: 'sv' | 'en'; routes?: Record<string, FakeRoute> } = {}) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  const api = await fakeApi(page, null, options.routes);
  await page.emulateMedia({ colorScheme: options.theme ?? 'light' });
  await page.context().addCookies([{ name: 'tl_lang', value: options.language ?? 'sv', url: 'http://127.0.0.1:4010' }]);
  await page.goto(path);
  await expect(page.locator('h1')).toBeVisible();
  return { problems, api };
}

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

for (const theme of THEMES) {
  for (const language of LANGUAGES) {
    test(`every page before sign-in passes axe (${theme}, ${language})`, async ({ page }) => {
      // Six pages, each with axe
      test.setTimeout(120_000);
      for (const path of PAGES) {
        const { problems } = await open(page, path, { theme, language });
        await expect(page.locator('html')).toHaveClass(theme);
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await expectNoAxeViolations(page);
        expect(problems, path).toEqual([]);
        page.removeAllListeners('console');
        page.removeAllListeners('pageerror');
      }
    });
  }
}

test('login shows each error under its field and the API’s error above the button', async ({ page }) => {
  await open(page, '/login', { routes: { 'POST /auth/login': () => ({ status: 401, body: apiErrorBody(401, 'invalidCredentials', 'Invalid credentials') }) } });
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page.getByLabel('E-postadress')).toHaveAccessibleDescription(/Skriv en e-postadress/);
  await expect(page.getByLabel('Lösenord')).toHaveAccessibleDescription('Skriv ditt lösenord');
  await page.getByLabel('E-postadress').fill('anna@example.se');
  await page.getByLabel('Lösenord').fill('fel');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await expect(page.locator('form').getByRole('alert')).toBeVisible();
});

test('login offers the confirm link again when the email is not confirmed', async ({ page }) => {
  const { api } = await open(page, '/login', {
    routes: {
      'POST /auth/login': () => ({ status: 403, body: apiErrorBody(403, 'confirmEmailFirst', 'Confirm your email first') }),
      'POST /auth/verify-email/resend': () => ({ body: { message: 'ok' } }),
    },
  });
  await page.getByLabel('E-postadress').fill('anna@example.se');
  await page.getByLabel('Lösenord').fill('hemligt1');
  await page.getByRole('button', { name: 'Logga in' }).click();
  await page.getByRole('button', { name: 'Skicka bekräftelselänken igen' }).click();
  await expect(page.getByRole('status')).toContainText('Kolla din inkorg');
  expect(api.sent.at(-1)).toEqual({ route: 'POST /auth/verify-email/resend', body: { email: 'anna@example.se' } });
});

test('signup in three steps sends no short name and the page’s language', async ({ page }) => {
  const { api } = await open(page, '/signup?plan=chat_pro', { routes: { 'POST /auth/signup': () => ({ body: { status: 'pending', waitsFor: 'email' } }) } });
  await expect(page.getByRole('radio', { name: /Chat Pro/ })).toBeChecked();
  await page.getByText('Chat', { exact: true }).click();
  await expect(page.getByRole('radio', { name: /^Chat\b(?! Pro)/ })).toBeChecked();
  await page.getByRole('button', { name: 'Fortsätt' }).click();

  await expect(page.getByRole('heading', { name: 'Ditt konto', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Fortsätt' }).click();
  await expect(page.getByLabel('Förnamn')).toHaveAccessibleDescription('Skriv ditt förnamn');
  await expect(page.getByLabel('Lösenord', { exact: true })).toHaveAccessibleDescription(/Minst 6 tecken.*Lösenordet är för kort/);
  await page.getByLabel('Förnamn').fill('Anna');
  await page.getByLabel('Efternamn').fill('Berg');
  await page.getByLabel('E-postadress').fill('anna@example.se');
  await page.getByLabel('Lösenord', { exact: true }).fill('hemligt1');
  await page.getByLabel('Lösenordet igen').fill('hemligt2');
  await page.getByRole('button', { name: 'Fortsätt' }).click();
  await expect(page.getByLabel('Lösenordet igen')).toHaveAccessibleDescription('Lösenorden är inte likadana');
  await page.getByLabel('Lösenordet igen').fill('hemligt1');
  await page.getByRole('button', { name: 'Fortsätt' }).click();

  await expect(page.getByRole('heading', { name: 'Företaget', exact: true })).toBeFocused();
  await expect(page.getByText('kortnamn')).toHaveCount(0);
  await page.getByLabel('Företagets namn').fill('Mobilfix Göteborg');
  await page.getByRole('button', { name: 'Skapa konto' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tack för din registrering' })).toBeVisible();
  await expectNoAxeViolations(page);
  expect(api.sent).toEqual([
    {
      route: 'POST /auth/signup',
      body: { email: 'anna@example.se', password: 'hemligt1', firstName: 'Anna', lastName: 'Berg', companyName: 'Mobilfix Göteborg', plan: 'chat', language: 'sv' },
    },
  ]);
});

test('a taken email takes signup back to the account step, the error under the field', async ({ page }) => {
  await open(page, '/signup', { routes: { 'POST /auth/signup': () => ({ status: 409, body: apiErrorBody(409, 'emailTaken', 'User with this email already exists') }) } });
  await page.getByRole('button', { name: 'Fortsätt' }).click();
  await page.getByLabel('Förnamn').fill('Anna');
  await page.getByLabel('Efternamn').fill('Berg');
  await page.getByLabel('E-postadress').fill('anna@example.se');
  await page.getByLabel('Lösenord', { exact: true }).fill('hemligt1');
  await page.getByLabel('Lösenordet igen').fill('hemligt1');
  await page.getByRole('button', { name: 'Fortsätt' }).click();
  await page.getByLabel('Företagets namn').fill('Mobilfix');
  await page.getByRole('button', { name: 'Skapa konto' }).click();
  await expect(page.getByRole('heading', { name: 'Ditt konto', exact: true })).toBeVisible();
  await expect(page.getByLabel('E-postadress')).toHaveAttribute('aria-invalid', 'true');
  // Back keeps what was typed
  await expect(page.getByLabel('Förnamn')).toHaveValue('Anna');
});

test('a new password from the reset link: the rule at the field, then done', async ({ page }) => {
  const { api } = await open(page, '/reset-password?token=abc', { routes: { 'POST /auth/reset-password': () => ({ body: { message: 'ok' } }) } });
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel('Nytt lösenord', { exact: true }).fill('kort');
  await page.getByRole('button', { name: 'Spara det nya lösenordet' }).click();
  await expect(page.getByLabel('Nytt lösenord', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Nytt lösenord', { exact: true }).fill('hemligt1');
  await page.getByLabel('Nytt lösenord igen').fill('hemligt1');
  await page.getByRole('button', { name: 'Spara det nya lösenordet' }).click();
  await expect(page.getByRole('heading', { name: 'Lösenordet är bytt' })).toBeVisible();
  expect(api.sent).toEqual([{ route: 'POST /auth/reset-password', body: { token: 'abc', newPassword: 'hemligt1' } }]);
});
