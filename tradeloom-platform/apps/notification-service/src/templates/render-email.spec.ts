import type { EmailJob } from '@app/shared';
import type { Shop } from '../shop.service';
import { DEFAULT_TEXTS, renderEmail } from './render-email';
import { footerLine, parseBody, renderText } from './text-format';
import { firstName } from './trade-in-request';

const shop: Shop = {
  name: 'PhoneNeed',
  email: 'support@example.com',
  website: 'https://phoneneed.example/',
  phone: '08-123',
  locale: 'sv-SE',
  currency: 'SEK',
};

const request = {
  number: 1001,
  devices: [
    { name: 'iPhone 13', storage: '128 GB', offer: 1850 },
    { name: 'Pixel <b>8</b>', storage: null, offer: 2170 },
  ],
  offerTotal: 4020,
  payoutMethod: 'swish' as const,
};
const ref = { resourceType: 'trade_in_request', resourceId: 'r1' };

describe('renderEmail', () => {
  const received: EmailJob = {
    tenantId: 't1',
    kind: 'trade_in_request_received',
    to: 'anna@example.com',
    data: { ...request, customerName: '  Anna Svensson ' },
    ref,
  };

  it('writes the customer’s confirmation with devices, total and payout method', () => {
    const email = renderEmail(
      received,
      DEFAULT_TEXTS[received.kind],
      shop,
      'https://app.example',
    );
    expect(email.subject).toBe('Vi har tagit emot din förfrågan #1001');
    expect(email.text).toContain('Hej Anna!');
    expect(email.text).toMatch(/iPhone 13, 128 GB – 1\s850\skr/);
    expect(email.text).toMatch(/Prisförslag totalt: 4\s020\skr/);
    expect(email.text).toContain('Utbetalning: Swish');
    expect(email.text).toContain('1. Vi skickar en förbetald fraktsedel');
  });

  it('escapes every value in the HTML version, never in the plain text', () => {
    const email = renderEmail(
      received,
      DEFAULT_TEXTS[received.kind],
      shop,
      'https://app.example',
    );
    expect(email.html).toContain('Pixel &lt;b&gt;8&lt;/b&gt;');
    expect(email.html).not.toContain('<b>8</b>');
    expect(email.text).toContain('Pixel <b>8</b>');
  });

  it('ends both versions with the shop’s footer', () => {
    const email = renderEmail(
      received,
      DEFAULT_TEXTS[received.kind],
      shop,
      'https://app.example',
    );
    const footer =
      'PhoneNeed · phoneneed.example · support@example.com · 08-123';
    expect(email.text.endsWith(footer)).toBe(true);
    expect(email.html).toContain(footer);
  });

  it('writes the shop’s alert with the count, the total and a link to Tradeloom', () => {
    const email = renderEmail(
      { kind: 'trade_in_request_alert', data: request },
      DEFAULT_TEXTS.trade_in_request_alert,
      shop,
      'https://app.example',
    );
    expect(email.subject).toMatch(
      /^Ny inbytesförfrågan #1001 – 2 enheter, 4\s020\skr$/,
    );
    expect(email.text).toContain(
      'Öppna förfrågan i Tradeloom: https://app.example/trade-in',
    );
    expect(email.html).toContain('<a href="https://app.example/trade-in">');
  });

  it('says "1 enhet" for one device', () => {
    const email = renderEmail(
      {
        kind: 'trade_in_request_alert',
        data: { ...request, devices: [request.devices[0]], offerTotal: 1850 },
      },
      DEFAULT_TEXTS.trade_in_request_alert,
      shop,
      'https://app.example',
    );
    expect(email.subject).toMatch(/– 1 enhet, 1\s850\skr$/);
  });
});

describe('footerLine and firstName', () => {
  it('leaves out what the shop has not filled in', () => {
    expect(footerLine({ ...shop, website: null, phone: null })).toBe(
      'PhoneNeed · support@example.com',
    );
  });

  it('takes the first word of the name, or the name itself', () => {
    expect(firstName('Anna Maria Svensson')).toBe('Anna');
    expect(firstName('Anna')).toBe('Anna');
  });
});

describe('the text format', () => {
  it('reads paragraphs, a heading, a numbered list and a bold line', () => {
    expect(
      parseBody(
        'Hej!\nRad två\n\n## Rubrik\n\n1. Ett\n2. Två\n\n\n**Fet**\r\n\r\nSlut  ',
      ),
    ).toEqual([
      { lines: ['Hej!', 'Rad två'], bold: false },
      { heading: 'Rubrik' },
      { steps: ['Ett', 'Två'] },
      { lines: ['Fet'], bold: true },
      { lines: ['Slut'], bold: false },
    ]);
  });

  const render = (body: string, values = {}) =>
    renderText(
      shop,
      { subject: 'Ämne {number}', body },
      { number: '7', ...values },
    );

  it('gives a multi-line value its own lines in a paragraph, one line in the subject', () => {
    const email = render('Enheter:\n{devices}', {
      devices: 'A – 1 kr\nB – 2 kr',
    });
    expect(email.text).toContain('Enheter:\nA – 1 kr\nB – 2 kr');
    expect(email.html).toContain('Enheter:<br>A – 1 kr<br>B – 2 kr');
    const subject = renderText(
      shop,
      { subject: '{devices}', body: 'x' },
      { devices: 'A\nB' },
    );
    expect(subject.subject).toBe('A, B');
  });

  it('keeps a value that looks like markup as text', () => {
    const email = render('{name}', { name: '## <i>Inte rubrik</i>' });
    expect(email.html).not.toContain('<h2');
    expect(email.html).toContain('## &lt;i&gt;Inte rubrik&lt;/i&gt;');
  });

  it('links an address without the full stop after it, escaped in the href', () => {
    const email = render('Se https://x.example/a?b=1&c=2.');
    expect(email.html).toContain(
      '<a href="https://x.example/a?b=1&amp;c=2">https://x.example/a?b=1&amp;c=2</a>.',
    );
  });

  it('leaves an unknown placeholder as written', () => {
    expect(render('Hej {okänd}').text).toContain('Hej {okänd}');
  });
});
