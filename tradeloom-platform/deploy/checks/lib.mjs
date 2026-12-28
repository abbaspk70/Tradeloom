// Shared by the live checks (README.md). They run on the Mac, never on the server.
import { execFileSync } from 'node:child_process';
import puppeteer from 'puppeteer-core';

export const SITE = (process.env.TRADELOOM_SITE || 'https://tradeloom.srv1136771.hstgr.cloud').replace(/\/$/, '');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let checks = 0;
let failed = 0;

/** One check's line: ok or FAIL, with what was seen */
export function ok(name, pass, detail = '') {
  checks++;
  if (!pass) failed++;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

/** The summary line; exit code 1 when a check failed */
export function done() {
  console.log(`\n${checks - failed}/${checks} passed`);
  process.exit(failed ? 1 : 0);
}

export const launch = () => puppeteer.launch({ executablePath: CHROME, headless: true });

/** Collects CSP refusals, page errors and failed requests of a page */
export function watch(page) {
  const seen = { blocked: [], failedRequests: [] };
  const where = () => page.url().replace(SITE, '');
  // A violation the browser reports without a console message (a caught eval, for one) is
  // written to the console, so the filter below sees it too
  page.evaluateOnNewDocument(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      console.error(`Content Security Policy violation: ${e.effectiveDirective} ${e.blockedURI || 'inline'}`),
    );
  });
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) seen.blocked.push(`${where()}: ${m.text().slice(0, 180)}`);
  });
  page.on('pageerror', (e) => seen.blocked.push(`${where()}: page error ${String(e.message).slice(0, 160)}`));
  page.on('response', (r) => {
    if (r.status() >= 400) seen.failedRequests.push(`${r.status()} ${r.url().replace(SITE, '')}`);
  });
  return seen;
}

/**
 * The test shop's sign-in (docs/deploy.md → The test shop), from the Mac's Keychain:
 * never in the repository, never printed.
 */
export function testShopLogin() {
  const service = 'tradeloom-live-test-shop';
  try {
    const attributes = execFileSync('security', ['find-generic-password', '-s', service], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
    const email = /"acct"<blob>="([^"]+)"/.exec(attributes)?.[1];
    const password = execFileSync('security', ['find-generic-password', '-s', service, '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    if (!email || !password) throw new Error('empty');
    return { email, password };
  } catch {
    console.error(`No Keychain item "${service}" (docs/deploy.md → The test shop)`);
    process.exit(2);
  }
}

/** Signs in through the login page, like a person */
export async function signIn(page, { email, password }) {
  await page.goto(`${SITE}/login`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.type('input[type="email"]', email);
  await page.type('input[type="password"]', password);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0', timeout: 60000 }).catch(() => {}),
    page.click('button[type="submit"]'),
  ]);
  return page.url().includes('/dashboard');
}

/** A request as the signed-in page makes it (its own session) */
export const apiInPage = (page, path) =>
  page.evaluate(async (path) => {
    const tokens = JSON.parse(localStorage.getItem('auth_tokens'));
    const response = await fetch(`/api${path}`, {
      headers: { authorization: `Bearer ${tokens.accessToken}`, 'x-tenant-id': localStorage.getItem('tenant_id') },
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, path);

/** Whether the chat widget is drawn in this frame (it draws in a shadow root) */
export const widgetDrawn = (frame) =>
  frame
    .evaluate(() => [...document.querySelectorAll('body *')].some((el) => el.shadowRoot && el.shadowRoot.querySelectorAll('*').length > 5))
    .catch(() => false);
