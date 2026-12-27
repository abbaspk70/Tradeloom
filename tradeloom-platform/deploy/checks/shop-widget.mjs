// The live shop's website (phoneneed.se): the chat widget loads and opens, no script errors.
// Sends no message. Optional: node shop-widget.mjs "text the widget script must contain"
import { ok, done, launch } from './lib.mjs';

const SHOP_SITE = process.env.SHOP_SITE || 'https://phoneneed.se/';
const mustContain = process.argv[2];
const browser = await launch();
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 900 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(SHOP_SITE, { waitUntil: 'networkidle2', timeout: 60000 });
  const shown = await page
    .waitForFunction(() => !!document.querySelector('#tradeloom-chat')?.shadowRoot?.querySelector('.button'), { timeout: 20000 })
    .then(() => true, () => false);
  ok('the chat button is on the shop’s site', shown);
  const script = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => s.includes('chat-widget.js')) ?? null);
  if (shown) {
    await page.evaluate(() => document.querySelector('#tradeloom-chat').shadowRoot.querySelector('.button').click());
    await new Promise((r) => setTimeout(r, 1500));
    const state = await page.evaluate(() => {
      const root = document.querySelector('#tradeloom-chat').shadowRoot;
      const logo = root.querySelector('.head img');
      return {
        open: root.querySelector('.panel').classList.contains('open'),
        greeting: !!root.querySelector('.msg.bot')?.textContent,
        logoLoaded: logo ? logo.naturalWidth > 0 : null,
      };
    });
    ok('it opens with the greeting', state.open && state.greeting, JSON.stringify(state));
    ok('its logo loads (when it has one)', state.logoLoaded !== false);
  }
  const widgetErrors = errors.filter((e) => /tradeloom|chat-widget/i.test(e));
  ok('no widget script errors', widgetErrors.length === 0, `${widgetErrors.join(' / ')} (the site's own: ${errors.length - widgetErrors.length})`);
  if (mustContain && script) {
    const text = await (await fetch(script)).text();
    ok(`the script contains "${mustContain}"`, text.includes(mustContain));
  }
} finally {
  await browser.close().catch(() => {});
}
done();
