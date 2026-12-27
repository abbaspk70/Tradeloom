// Live, signed in as the test shop (docs/deploy.md → The test shop): every main screen loads
// with nothing blocked and no failed request; the chat preview draws. Changes nothing.
// node signed-in.mjs --upload also uploads one small image to Cloudinary from Chat → Look,
// without saving it (it shows as unused in Image storage after a day; delete it there).
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { SITE, ok, done, launch, watch, testShopLogin, signIn, apiInPage, widgetDrawn } from './lib.mjs';

const upload = process.argv.includes('--upload');
const SCREENS = [
  '/dashboard', '/entities', '/nodes', '/services', '/service-templates', '/custom-fields', '/trade-in', '/content-drafts',
  '/chat', '/chat?tab=look', '/chat?tab=website', '/chat?tab=knowledge', '/chat?tab=try', '/chat?tab=usage',
  '/chat/leads', '/chat/conversations', '/chat/unanswered', '/integrations',
  '/settings?tab=business', '/settings?tab=locations', '/settings?tab=emails', '/settings?tab=images',
  '/settings?tab=team', '/settings?tab=billing', '/settings?tab=api-tokens',
];

const browser = await launch();
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 1000 });
  const seen = watch(page);
  ok('signed in through the login page', await signIn(page, testShopLogin()), page.url().replace(SITE, ''));

  const notInPlan = [];
  for (const screen of SCREENS) {
    await page.goto(`${SITE}${screen}`, { waitUntil: 'networkidle0', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 700));
    if ((await page.evaluate(() => document.body.innerText)).includes('Not in your plan')) notInPlan.push(screen);
  }
  console.log(`     (not in the test shop's plan: ${notInPlan.join(' ') || 'none'})`);

  await page.goto(`${SITE}/chat?tab=look`, { waitUntil: 'networkidle0', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1000));
  const preview = page.frames().find((f) => f.parentFrame() === page.mainFrame());
  ok('Chat → Look: the preview draws the widget', preview ? await widgetDrawn(preview) : false);

  if (upload) {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'tl-check-')), 'check.png');
    writeFileSync(file, tinyPng());
    const uploads = [];
    page.on('response', (r) => { if (r.url().startsWith('https://api.cloudinary.com/')) uploads.push(r.status()); });
    await (await page.$('input[type="file"]'))?.uploadFile(file);
    await page
      .waitForFunction(() => [...document.querySelectorAll('img')].some((img) => img.src.includes('res.cloudinary.com') && img.complete && img.naturalWidth > 0), { timeout: 30000 })
      .catch(() => {});
    ok('an image uploads straight to Cloudinary and shows', uploads.includes(200), JSON.stringify(uploads));
    await page.goto(`${SITE}/dashboard`, { waitUntil: 'networkidle0', timeout: 60000 }); // leave without Save
  }
  const settings = await apiInPage(page, '/chat/settings');
  ok('the test shop’s chat is still switched off', settings.status === 200 && settings.body?.enabled === false, JSON.stringify({ status: settings.status, enabled: settings.body?.enabled }));

  ok('nothing blocked, no page error', seen.blocked.length === 0, seen.blocked.slice(0, 5).join(' / '));
  ok('no failed requests', seen.failedRequests.length === 0, seen.failedRequests.slice(0, 8).join(' / '));
} finally {
  await browser.close().catch(() => {});
}
done();

// A 16×16 grey PNG
function tinyPng() {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let x = 0xffffffff;
    for (const b of buf) x = table[(x ^ b) & 0xff] ^ (x >>> 8);
    return (x ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(16, 0);
  header.writeUInt32BE(16, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = Buffer.concat(Array.from({ length: 16 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(48, 0x60)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
