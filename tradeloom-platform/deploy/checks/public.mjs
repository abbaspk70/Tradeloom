// Live, without a sign-in: health, the pages, the website's review copy, security headers, the widget script on another
// site, framing refused. Optional: node public.mjs /api/new/route PUT:/api/other … (each must
// answer 401; a route without a method is tried with GET and POST, METHOD: tries only that one).
import http from 'node:http';
import { SITE, ok, done, launch, watch } from './lib.mjs';

const status = async (path, method = 'GET') => (await fetch(SITE + path, { method, redirect: 'manual' })).status;

ok('/api/health: 200', (await status('/api/health')) === 200);
const pages = ['/', '/login', '/signup', '/dashboard', '/chat', '/chat/leads', '/settings'];
const pageStatus = await Promise.all(pages.map((path) => status(path)));
ok('pages: 200', pageStatus.every((s) => s === 200), pages.map((p, i) => `${p} ${pageStatus[i]}`).join(', '));
// A demo's page (go-to-market.md → M3b): never indexed; its routes open only with a demo link's secret
const demoPage = await (await fetch(`${SITE}/prova`)).text();
ok('/prova: noindex', /<meta name="robots" content="noindex, nofollow"/.test(demoPage));
const demoLink = async (body) => (await fetch(`${SITE}/api/demo-link/page`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).status;
const [noSecret, unknownSecret] = await Promise.all([demoLink({}), demoLink({ secret: 'x'.repeat(43) })]);
ok('/api/demo-link/page: 400 without a secret, 404 with an unknown one', noSecret === 400 && unknownSecret === 404, `${noSecret}, ${unknownSecret}`);
for (const arg of process.argv.slice(2)) {
  const named = /^(GET|POST|PUT|PATCH|DELETE):(\/.*)$/i.exec(arg);
  const route = named ? named[2] : arg;
  const methods = named ? [named[1].toUpperCase()] : ['GET', 'POST'];
  const answers = await Promise.all(methods.map((method) => status(route, method)));
  ok(`${arg}: 401 without a sign-in`, answers.includes(401), methods.map((m, i) => `${m} ${answers[i]}`).join(', '));
}

// Headers (root CLAUDE.md → Standard Practice)
const login = await fetch(`${SITE}/login`);
const header = (name) => login.headers.get(name);
const csp = header('content-security-policy') ?? '';
ok('pages: CSP, production (no unsafe-eval), framing refused', csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'") && !csp.includes('unsafe-eval'), csp.slice(0, 120));
ok('pages: HSTS, nosniff, X-Frame-Options, referrer policy', /max-age=\d+/.test(header('strict-transport-security') ?? '') && header('x-content-type-options') === 'nosniff' && header('x-frame-options') === 'DENY' && header('referrer-policy') === 'strict-origin-when-cross-origin');
const widget = await fetch(`${SITE}/chat-widget.js`);
ok('widget script: 200, JavaScript, no Cross-Origin-Resource-Policy', widget.status === 200 && /javascript/.test(widget.headers.get('content-type') ?? '') && !widget.headers.get('cross-origin-resource-policy'));

// Another website: loads the widget script; tries to frame the dashboard
const other = http
  .createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    if (req.url === '/frame') return res.end(`<iframe src="${SITE}/login" width="600" height="400"></iframe>`);
    res.end(`<!doctype html><body><script src="${SITE}/chat-widget.js" data-key="tl_chat_not_a_key"></script></body>`);
  })
  .listen(0, '127.0.0.1');
await new Promise((resolve) => other.once('listening', resolve));
const otherSite = `http://127.0.0.1:${other.address().port}`;
const browser = await launch();
try {
  const page = await browser.newPage();
  const seen = watch(page);
  for (const path of ['/login', '/signup', '/forgot-password']) await page.goto(SITE + path, { waitUntil: 'networkidle0', timeout: 60000 });
  ok('login, signup, forgot-password: nothing blocked', seen.blocked.length === 0, seen.blocked.join(' / '));
  // The website's review copy (go-to-market.md → M1): its own nonce policy, nothing blocked
  const websitePages = ['/preview', '/preview/priser', '/preview/verkstader', '/preview/kontakt'];
  const websiteStatus = [];
  for (const path of websitePages) {
    const response = await page.goto(SITE + path, { waitUntil: 'networkidle0', timeout: 60000 });
    const policy = response.headers()['content-security-policy'] ?? '';
    websiteStatus.push(response.status() === 200 && /script-src[^;]*'nonce-/.test(policy) && !/script-src[^;]*unsafe-inline/.test(policy) ? 'ok' : `${path} ${response.status()}`);
  }
  ok('website: 200 with a nonce policy, nothing blocked', websiteStatus.every((s) => s === 'ok') && seen.blocked.length === 0, [...websiteStatus.filter((s) => s !== 'ok'), ...seen.blocked].join(' / '));
  const shop = await browser.newPage();
  await shop.goto(`${otherSite}/`, { waitUntil: 'networkidle0', timeout: 60000 });
  ok('another site loads and runs the widget script', await shop.evaluate(() => window.__chatWidget === true));
  await shop.goto(`${otherSite}/frame`, { waitUntil: 'networkidle0', timeout: 60000 });
  const framed = shop.frames().find((f) => f.url().startsWith(SITE));
  const framedText = framed ? await framed.evaluate(() => document.body?.innerText ?? '').catch(() => '') : '';
  ok('another site cannot frame the dashboard', framedText.trim().length === 0, framedText.slice(0, 80));
} finally {
  await browser.close().catch(() => {});
  other.close();
}
done();
