import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fakeApi } from './fake-api';

// The component gallery (/dev/ui) in every theme and language: no accessibility violations
// (WCAG 2.1 AA, colour contrast included), no CSP violations or errors, and the form pattern's
// errors joined to their fields
const THEMES = ['light', 'dark'] as const;
const LANGUAGES = ['sv', 'en'] as const;

async function openGallery(page: Page, theme: (typeof THEMES)[number], language: (typeof LANGUAGES)[number]) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.emulateMedia({ colorScheme: theme });
  await page.context().addCookies([{ name: 'tl_lang', value: language, url: 'http://127.0.0.1:4010' }]);
  await page.goto('/dev/ui');
  await expect(page.locator('html')).toHaveClass(theme);
  await expect(page.locator('html')).toHaveAttribute('lang', language);
  return problems;
}

async function expectNoAxeViolations(page: Page, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (include) builder = builder.include(include);
  const { violations } = await builder.analyze();
  expect(violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`)).toEqual([]);
}

for (const theme of THEMES) {
  for (const language of LANGUAGES) {
    test.describe(`${theme}, ${language}`, () => {
      test('the gallery passes axe and loads without errors', async ({ page }) => {
        const problems = await openGallery(page, theme, language);
        await expectNoAxeViolations(page);
        expect(problems).toEqual([]);
      });

      test('an empty form shows each error under its field, joined to it', async ({ page }) => {
        await openGallery(page, theme, language);
        await page.getByRole('button', { name: 'Spara ändringar' }).last().click();
        const name = page.getByLabel('Namn', { exact: true });
        await expect(name).toHaveAttribute('aria-invalid', 'true');
        await expect(name).toHaveAccessibleDescription('Skriv ditt namn');
        await expect(page.getByLabel('E-postadress', { exact: true }).first()).toHaveAccessibleDescription(/Hit skickas bekräftelsen\..*namn@exempel\.se/);
        await expect(page.getByRole('combobox', { name: 'Plats' })).toHaveAccessibleDescription('Välj en plats');
        await expectNoAxeViolations(page, 'form');
      });

      test('the dialog, confirm dialog and side panel pass axe, close on Escape and return focus', async ({ page }) => {
        await openGallery(page, theme, language);
        const close = language === 'sv' ? 'Stäng' : 'Close';
        for (const [opener, role] of [
          ['Öppna dialog', 'dialog'],
          ['Ta bort …', 'alertdialog'],
          ['Öppna panel', 'dialog'],
        ] as const) {
          const button = page.getByRole('button', { name: opener });
          await button.click();
          const overlay = page.getByRole(role);
          await expect(overlay).toBeVisible();
          // Measure contrast after the opening animation, not halfway through its fade
          await overlay.evaluate((element) => Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)));
          if (role === 'dialog') await expect(overlay.getByRole('button', { name: close })).toBeVisible();
          if (role === 'alertdialog') await expect(overlay.getByRole('button', { name: 'Avbryt' })).toBeFocused();
          await expectNoAxeViolations(page, `[role=${role}]`);
          await page.keyboard.press('Escape');
          await expect(overlay).toBeHidden();
          await expect(button).toBeFocused();
        }
      });
    });
  }
}

test('the theme switch changes the theme and keeps it after a reload', async ({ page }) => {
  await openGallery(page, 'light', 'sv');
  await page.getByRole('radio', { name: 'Mörkt' }).click();
  await expect(page.locator('html')).toHaveClass('dark');
  await page.reload();
  await expect(page.locator('html')).toHaveClass('dark');
  await expect(page.getByRole('radio', { name: 'Mörkt' })).toHaveAttribute('aria-checked', 'true');
});

test('a screen not yet moved stays light when the device is dark', async ({ page }) => {
  await fakeApi(page, { user: { role: 'TENANT_ADMIN', features: ['chat', 'trade_in'] } });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/trade-in');
  await expect(page.locator('#main')).toBeVisible();
  await expect(page.locator('html')).toHaveClass('light');
});

test('a toast is shown, announced and closed with its button', async ({ page }) => {
  await openGallery(page, 'dark', 'en');
  await page.getByRole('button', { name: 'Visa avisering' }).click();
  const notice = page.getByRole('status').filter({ hasText: 'Inbjudan skickades' });
  await expect(notice).toBeVisible();
  await expectNoAxeViolations(page, 'li[data-state=open]');
  await page.getByRole('region', { name: /Notifications/ }).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('Inbjudan skickades')).toHaveCount(0);
});
