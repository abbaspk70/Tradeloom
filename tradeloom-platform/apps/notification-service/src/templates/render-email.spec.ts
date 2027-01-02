import { EMAIL_KINDS, unknownPlaceholders } from '@app/shared';
import type { EmailData, EmailJob, EmailKind } from '@app/shared';
import type { Shop } from '../shop.service';
import { DEFAULT_TEXTS, PREVIEW_CONTENT, renderEmail } from './render-email';
import type { EmailContent } from './render-email';
import { footerLine, parseBody, renderText } from './text-format';
import { firstName } from './trade-in-request';
import { TRADELOOM_LANGUAGES, tradeloomSender, weekName } from './tradeloom';

const TRADELOOM_TEXTS = TRADELOOM_LANGUAGES.en.texts;
const TRADELOOM_SENDER = tradeloomSender('en', { website: null, email: null });

const shop: Shop = {
  name: 'PhoneNeed',
  email: 'support@example.com',
  website: 'https://phoneneed.example/',
  phone: '08-123',
  locale: 'sv-SE',
  currency: 'SEK',
  address: null,
};

const request = {
  number: 1001,
  devices: [
    { name: 'iPhone 13', storage: '128 GB', offer: 1850, finalPrice: null },
    { name: 'Pixel <b>8</b>', storage: null, offer: 2170, finalPrice: null },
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

describe('the status emails (3–6)', () => {
  const pickupShop: Shop = {
    ...shop,
    address: 'PhoneNeed Vasastan\nOdengatan 1\n113 22 Stockholm',
  };
  const preview = (kind: EmailKind, from: Shop = shop) =>
    renderEmail(
      PREVIEW_CONTENT[kind],
      DEFAULT_TEXTS[kind],
      from,
      'https://app.example',
    );

  it('uses in every default text only the placeholders its kind has', () => {
    for (const kind of EMAIL_KINDS) {
      const text = DEFAULT_TEXTS[kind];
      expect([
        kind,
        unknownPlaceholders(kind, `${text.subject}\n${text.body}`),
      ]).toEqual([kind, []]);
    }
  });

  it('names the devices in the arrival email', () => {
    const email = preview('trade_in_device_arrived');
    expect(email.text).toContain('Vi har tagit emot iPhone 13 och iPhone 14.');
    expect(email.text).toContain('oftast inom 2 arbetsdagar');
  });

  it('shows each device’s offer and final price and the note in the lower price email', () => {
    const email = preview('trade_in_final_price_lower');
    expect(email.text).toMatch(/iPhone 14: 2\s170\skr → 1\s700\skr/);
    expect(email.text).toContain('Skärmen på iPhone 14 har en spricka');
    expect(email.text).toMatch(/Nytt pris totalt: 3\s550\skr/);
    expect(email.html).toMatch(
      /<strong>Nytt pris totalt: 3\s550\skr<\/strong>/,
    );
  });

  it('leaves out the note’s paragraph when there is no note', () => {
    const content = PREVIEW_CONTENT.trade_in_final_price_lower;
    const email = renderEmail(
      {
        ...content,
        data: { ...content.data, customerNote: null },
      } as typeof content,
      DEFAULT_TEXTS.trade_in_final_price_lower,
      shop,
      'https://app.example',
    );
    expect(email.text).toMatch(/1\s700\skr\n\nNytt pris totalt/);
    expect(email.html).not.toContain('<p style="margin:0 0 16px"></p>');
  });

  it('tells a bank transfer customer when the money arrives', () => {
    expect(preview('trade_in_paid').text).toContain('1–2 bankdagar');
  });

  it('gives the shop’s address in the pickup email', () => {
    const email = preview('trade_in_returned_pickup', pickupShop);
    expect(email.text).toContain(
      'PhoneNeed Vasastan\nOdengatan 1\n113 22 Stockholm',
    );
    expect(email.html).toContain('Odengatan 1<br>113 22 Stockholm');
  });
});

describe('the password reset email (Tradeloom’s own)', () => {
  it('links to the reset page with the token, in English, as Tradeloom', () => {
    const email = renderEmail(
      {
        kind: 'password_reset',
        data: { email: 'owner@example.test', token: 'a b&c' },
      },
      TRADELOOM_TEXTS.password_reset,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(email.subject).toBe('Reset your Tradeloom password');
    expect(email.text).toContain(
      'Reset it here: https://app.example/reset-password?token=a%20b%26c',
    );
    expect(email.text).toContain('(owner@example.test)');
    expect(email.html).toContain(
      '<a href="https://app.example/reset-password?token=a%20b%26c">',
    );
    expect(email.html).toContain('<html lang="en">');
    expect(email.text.endsWith('--\n\nTradeloom')).toBe(true);
  });
});

describe('the team invitation (Tradeloom’s own)', () => {
  it('names the shop and the inviter and links to the accept page', () => {
    const email = renderEmail(
      {
        kind: 'team_invite',
        data: {
          shopName: 'Phone <Need>',
          inviterName: 'Ali Ahmed',
          firstName: 'Sara',
          token: 'x y',
        },
      },
      TRADELOOM_TEXTS.team_invite,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(email.subject).toBe(
      'Ali Ahmed invited you to Phone <Need> on Tradeloom',
    );
    expect(email.text).toContain('Hi Sara,');
    expect(email.text).toContain(
      'https://app.example/accept-invite?token=x%20y',
    );
    // A shop name is a value: escaped, never markup
    expect(email.html).toContain('Phone &lt;Need&gt;');
    expect(email.html).not.toContain('Phone <Need>');
  });
});

describe('the demo request email (Tradeloom’s own)', () => {
  it('tells a super admin who asked and links to the demo', () => {
    const email = renderEmail(
      {
        kind: 'demo_interest_alert',
        data: {
          shopName: 'exempelfix.se',
          name: 'Anna Svensson',
          email: 'anna@example.test',
          phone: null,
          message: null,
          demoId: 'd1',
        },
      },
      TRADELOOM_TEXTS.demo_interest_alert,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(email.subject).toBe('exempelfix.se wants its Tradeloom demo');
    expect(email.text).toContain(
      "Anna Svensson (anna@example.test, no phone) asked for exempelfix.se's demo from its link.",
    );
    expect(email.text).toContain('https://app.example/owner/demos/d1');
  });
});

describe('the signup approval emails (Tradeloom’s own)', () => {
  it('tells a super admin who signed up and links to the Signups screen', () => {
    const email = renderEmail(
      {
        kind: 'signup_review_alert',
        data: {
          shopName: 'Fix <Shop>',
          ownerName: 'Sara Berg',
          ownerEmail: 'sara@example.test',
          plan: 'Chat',
        },
      },
      TRADELOOM_TEXTS.signup_review_alert,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(email.subject).toBe('New Tradeloom signup: Fix <Shop>');
    expect(email.text).toContain(
      'Sara Berg (sara@example.test) signed up Fix <Shop> on Tradeloom, plan Chat.',
    );
    expect(email.text).toContain(
      'Nobody of the shop can sign in until you approve it: https://app.example/owner/signups',
    );
    expect(email.html).toContain('Fix &lt;Shop&gt;');
  });

  it('tells the person who signed up that they can sign in', () => {
    const email = renderEmail(
      {
        kind: 'signup_approved',
        data: { shopName: 'Fix Shop', firstName: 'Sara' },
      },
      TRADELOOM_TEXTS.signup_approved,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(email.subject).toBe('Your Tradeloom account is approved');
    expect(email.text).toContain('Hi Sara,');
    expect(email.text).toContain('Sign in here: https://app.example/login');
  });

  it('tells a waiting owner the signup arrived, with the confirm link', () => {
    const email = renderEmail(
      {
        kind: 'signup_received',
        data: { shopName: 'Fix Shop', firstName: 'Sara', token: 'a b' },
      },
      TRADELOOM_TEXTS.signup_received,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(email.subject).toBe('We got your Tradeloom signup for Fix Shop');
    expect(email.text).toContain('Hi Sara,');
    expect(email.text).toContain('as soon as yours is approved');
    expect(email.text).toContain(
      'https://app.example/verify-email?token=a%20b',
    );
  });

  it('says the shop opens on confirming when signups are not approved by hand', () => {
    const owner = renderEmail(
      {
        kind: 'signup_received',
        data: {
          shopName: 'Fix Shop',
          firstName: 'Sara',
          token: 'tok',
          opensOnConfirm: true,
        },
      },
      TRADELOOM_TEXTS.signup_received,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(owner.text).toContain(
      'Your shop opens, with its free trial, as soon as you confirm your email address here: https://app.example/verify-email?token=tok',
    );
    expect(owner.text).not.toContain('approved');
    const operator = renderEmail(
      {
        kind: 'signup_review_alert',
        data: {
          shopName: 'Fix Shop',
          ownerName: 'Sara Berg',
          ownerEmail: 'sara@example.test',
          opensOnConfirm: true,
        },
      },
      TRADELOOM_TEXTS.signup_review_alert,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(operator.text).toContain('No action needed');
    expect(operator.text).toContain('https://app.example/owner/signups');
    expect(operator.text).not.toContain('until you approve it');
  });

  it('sends the confirm link alone', () => {
    const email = renderEmail(
      { kind: 'email_confirm', data: { firstName: 'Sara', token: 'tok' } },
      TRADELOOM_TEXTS.email_confirm,
      TRADELOOM_SENDER,
      'https://app.example',
    );
    expect(email.subject).toBe('Confirm your email for Tradeloom');
    expect(email.text).toContain('https://app.example/verify-email?token=tok');
  });
});

describe('the chat usage email (Tradeloom’s own)', () => {
  const usage = (percent: 80 | 100) =>
    renderEmail(
      {
        kind: 'chat_usage_alert',
        data: {
          shopName: 'Fix Shop',
          percent,
          messages: percent === 80 ? 4000 : 5000,
          allowance: 5000,
          month: '2026-12',
        },
      },
      TRADELOOM_TEXTS.chat_usage_alert,
      TRADELOOM_SENDER,
      'https://app.example',
    );

  it('tells the admins how much of the month is used and links to the Usage tab', () => {
    const email = usage(80);
    expect(email.subject).toBe(
      "Fix Shop: the chat has used 80 % of December 2026's messages",
    );
    expect(email.text).toContain(
      'has answered 4,000 of the 5,000 messages your plan includes for December 2026',
    );
    expect(email.text).toContain('When all are used');
    expect(email.text).toContain('https://app.example/chat?tab=usage');
  });

  it('says what visitors see once the month is used up', () => {
    expect(usage(100).text).toContain(
      'Until the month ends, the chat shows visitors the contact form',
    );
  });

  it('offers extra messages on Billing', () => {
    expect(usage(100).text).toContain(
      'buy extra messages under Settings → Billing: https://app.example/settings?tab=billing',
    );
  });
});

describe('the chat lead email', () => {
  it('gives the shop the visitor’s contact, question, the conversation and a link', () => {
    const email = renderEmail(
      {
        kind: 'chat_lead_alert',
        data: {
          name: ' Anna ',
          email: 'anna@example.com',
          phone: null,
          question: 'Kan ni i dag?',
          conversation: [
            { role: 'user', text: 'Vad kostar\nskärmbyte?' },
            { role: 'assistant', text: '1 990 kr.' },
          ],
        },
      },
      DEFAULT_TEXTS.chat_lead_alert,
      shop,
      'https://app.example',
    );
    expect(email.subject).toBe('Ny kontaktförfrågan från chatten – Anna');
    expect(email.text).toContain('anna@example.com');
    expect(email.text).toContain('Frågan: Kan ni i dag?');
    expect(email.text).toContain(
      'Besökare: Vad kostar skärmbyte?\nChatten: 1 990 kr.',
    );
    expect(email.text).toContain('https://app.example/chat/leads');
    expect(email.text).not.toContain('Tid som passar');
  });

  it('links to the lead itself on the Leads screen', () => {
    const email = renderEmail(
      {
        kind: 'chat_lead_alert',
        data: {
          name: 'Anna',
          email: 'anna@example.com',
          phone: null,
          question: 'Kan ni i dag?',
          conversation: [],
          leadId: '5f0c1d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
        },
      },
      DEFAULT_TEXTS.chat_lead_alert,
      shop,
      'https://app.example',
    );
    expect(email.text).toContain(
      'https://app.example/chat/leads?lead=5f0c1d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f',
    );
  });

  it('adds a booking request’s time to the question, also in a shop’s own text', () => {
    const email = renderEmail(
      {
        kind: 'chat_lead_alert',
        data: {
          name: 'Anna',
          email: null,
          phone: '070-123 45 67',
          question: 'Boka skärmbyte iPhone 13',
          preferredTime: ' tisdag eftermiddag ',
          conversation: [],
        },
      },
      { subject: 'Ny bokning', body: '{question}' },
      shop,
      'https://app.example',
    );
    expect(email.text).toContain(
      'Boka skärmbyte iPhone 13\nTid som passar besökaren: tisdag eftermiddag',
    );
  });

  it('adds the location the visitor chose to the question', () => {
    const email = renderEmail(
      {
        kind: 'chat_lead_alert',
        data: {
          name: 'Anna',
          email: null,
          phone: '070-123 45 67',
          question: 'Boka skärmbyte',
          location: 'Södermalm',
          conversation: [],
        },
      },
      { subject: 'Ny', body: '{question}' },
      shop,
      'https://app.example',
    );
    expect(email.text).toContain('Boka skärmbyte\nButik: Södermalm');
  });
});

describe('the visitor’s copy of the chat’s contact form', () => {
  it('thanks the visitor in the shop’s name, with the shop’s footer and nothing the visitor typed', () => {
    const email = renderEmail(
      PREVIEW_CONTENT.chat_lead_received,
      DEFAULT_TEXTS.chat_lead_received,
      shop,
      'https://app.example',
    );
    expect(email.subject).toBe('Vi har tagit emot ditt meddelande – PhoneNeed');
    expect(email.text).toContain('hör av oss så snart vi kan');
    expect(email.text).toContain('Har du inte skrivit till oss');
    expect(email.text).toContain('support@example.com');
    expect(email.text).not.toContain('app.example');
  });
});

describe('the booking confirmation to the visitor', () => {
  it('gives the agreed time, the note and the address in the shop’s name', () => {
    const email = renderEmail(
      PREVIEW_CONTENT.chat_booking_confirmed,
      DEFAULT_TEXTS.chat_booking_confirmed,
      shop,
      'https://app.example',
    );
    expect(email.subject).toBe('Din bokning är bekräftad – PhoneNeed');
    expect(email.text).toContain('Torsdag 14 januari kl. 10.00');
    expect(email.text).toContain('Ta med laddsladden');
    expect(email.text).toContain('support@example.com');
    expect(email.text).not.toContain('app.example');
  });

  it('gives the booking’s location, else the shop’s first one', () => {
    const render = (address?: string | null) =>
      renderEmail(
        {
          kind: 'chat_booking_confirmed',
          data: { bookedTime: 'I morgon kl. 9', note: null, address },
        },
        DEFAULT_TEXTS.chat_booking_confirmed,
        { ...shop, address: 'PhoneNeed Vasastan\nOdengatan 1' },
        'https://app.example',
      ).text;
    expect(render('PhoneNeed Södermalm\nGötgatan 5')).toContain('Götgatan 5');
    expect(render('PhoneNeed Södermalm\nGötgatan 5')).not.toContain(
      'Odengatan',
    );
    expect(render(null)).toContain('Odengatan 1');
    expect(render(undefined)).toContain('Odengatan 1');
  });

  it('leaves out an empty note', () => {
    const email = renderEmail(
      {
        kind: 'chat_booking_confirmed',
        data: { bookedTime: 'I morgon kl. 9', note: null },
      },
      DEFAULT_TEXTS.chat_booking_confirmed,
      shop,
      'https://app.example',
    );
    expect(email.text).toContain('I morgon kl. 9');
    expect(email.text).not.toContain('{shop_note}');
    expect(email.text).not.toMatch(/\n\n\n\n/);
  });
});

describe('the billing emails (Tradeloom’s own)', () => {
  const render = <
    K extends
      | 'billing_trial_ending'
      | 'billing_payment_failed'
      | 'billing_access_ended'
      | 'billing_pack_bought'
      | 'billing_price_change',
  >(
    kind: K,
    data: EmailData[K],
  ) =>
    renderEmail(
      { kind, data } as EmailContent,
      TRADELOOM_TEXTS[kind],
      TRADELOOM_SENDER,
      'https://app.example',
    );

  it('tells the admins when the trial ends and links to Billing', () => {
    const email = render('billing_trial_ending', {
      shopName: 'Fix Shop',
      planName: 'Chat',
      endsAt: '2027-01-10T23:30:00.000Z',
    });
    expect(email.subject).toBe(
      // 23:30 UTC on the 10th is the 11th in Sweden
      'Fix Shop: your Tradeloom trial ends on 11 January 2027',
    );
    expect(email.text).toContain(
      'Your trial of Chat for Fix Shop ends on 11 January 2027.',
    );
    expect(email.text).toContain('https://app.example/settings?tab=billing');
  });

  it('names the grace days after a failed payment', () => {
    const email = render('billing_payment_failed', {
      shopName: 'Fix Shop',
      planName: 'Chat Pro',
      graceDays: 7,
    });
    expect(email.subject).toBe(
      "Fix Shop: we couldn't take your Tradeloom payment",
    );
    expect(email.text).toContain('Your plan keeps working for 7 days.');
  });

  it('says why the plan ended, and that the data is kept', () => {
    for (const [reason, why] of [
      ['trial', 'The trial of Chat for Fix Shop has ended'],
      ['payment', 'failed again after the grace days'],
      ['cancelled', 'was cancelled and has now ended'],
    ] as const) {
      const email = render('billing_access_ended', {
        shopName: 'Fix Shop',
        planName: 'Chat',
        reason,
      });
      expect(email.subject).toBe('Fix Shop: your Tradeloom plan has ended');
      expect(email.text).toContain(why);
      expect(email.text).toContain("Tradeloom keeps your shop's data.");
    }
  });

  it('names the day an ended shop is deleted when the operator set a period', () => {
    const email = render('billing_access_ended', {
      shopName: 'Fix Shop',
      planName: 'Chat',
      reason: 'cancelled',
      deletesAt: '2027-12-28T23:30:00.000Z',
    });
    // The shop's day (Stockholm), not UTC's
    expect(email.text).toContain(
      "Tradeloom keeps your shop's data until 29 December 2027; then the shop and its data are deleted.",
    );
    expect(email.text).not.toContain('{data_kept}');
  });

  it('confirms the extra messages for the month', () => {
    const email = render('billing_pack_bought', {
      shopName: 'Fix Shop',
      messages: 1000,
      month: '2027-01',
    });
    expect(email.subject).toBe(
      'Fix Shop: 1,000 extra chat messages for January 2027',
    );
    expect(email.text).toContain(
      "1,000 extra chat messages are added to Fix Shop's chat for January 2027.",
    );
  });

  it('gives 30 days notice of a new price, both amounts and the day', () => {
    const email = render('billing_price_change', {
      shopName: 'Fix Shop',
      planName: 'Chat',
      currency: 'SEK',
      interval: 'month',
      from: 49500,
      to: 59550,
      movesAt: '2027-02-01T10:00:00.000Z',
    });
    expect(email.subject).toBe(
      'Fix Shop: the price of Chat changes on 1 February 2027',
    );
    expect(email.text).toContain(
      'From 1 February 2027, Chat for Fix Shop costs 595.50 kr a month excl. VAT, instead of 495 kr.',
    );
    expect(email.text).toContain('https://app.example/settings?tab=billing');
    const euro = render('billing_price_change', {
      shopName: 'Fix Shop',
      planName: 'Chat',
      currency: 'EUR',
      interval: 'year',
      from: 49000,
      to: 59000,
      movesAt: '2027-02-01T10:00:00.000Z',
    });
    expect(euro.text).toContain(
      'costs €590 a year excl. VAT, instead of €490.',
    );
  });
});

describe('the chat’s weekly summary (Tradeloom’s own)', () => {
  const week = (counts: Partial<EmailData['chat_weekly_summary']> = {}) =>
    renderEmail(
      {
        kind: 'chat_weekly_summary',
        data: {
          shopName: 'Fix Shop',
          from: '2026-12-21',
          to: '2026-12-27',
          conversations: 12,
          answered: 30,
          notAnswered: 2,
          leads: 3,
          booked: 1,
          month: '2026-12',
          messages: 1240,
          allowance: 5000,
          ...counts,
        },
      },
      TRADELOOM_TEXTS.chat_weekly_summary,
      TRADELOOM_SENDER,
      'https://app.example',
    );

  it('gives the week’s counts and links to the leads and the unanswered questions', () => {
    const email = week();
    expect(email.subject).toBe(
      'Fix Shop: your chat last week (21–27 December 2026)',
    );
    expect(email.text).toContain('12 conversations, 30 answers');
    expect(email.text).toContain(
      '3 contact requests came in, 1 booking confirmed.',
    );
    expect(email.text).toContain(
      '2 questions had no answer in your information',
    );
    expect(email.text).toContain('https://app.example/chat/unanswered');
    expect(email.text).toContain(
      'December 2026 so far: 1,240 of 5,000 messages.',
    );
    expect(email.text).toContain('https://app.example/chat/leads');
    expect(email.text).toContain('https://app.example/chat?tab=settings');
  });

  it('says one, leaves out what did not happen', () => {
    const email = week({
      conversations: 1,
      answered: 1,
      notAnswered: 0,
      leads: 0,
      booked: 0,
    });
    expect(email.text).toContain('1 conversation, 1 answer');
    expect(email.text).toContain('No contact requests.');
    expect(email.text).not.toContain('had no answer');
    expect(email.text).not.toMatch(/\n\n\n\n/);
  });

  it('names a week across months and years in full', () => {
    expect(weekName('2026-11-30', '2026-12-06', 'en-GB')).toBe(
      '30 November – 6 December 2026',
    );
    expect(weekName('2026-12-28', '2027-01-03', 'en-GB')).toBe(
      '28 December 2026 – 3 January 2027',
    );
  });
});

describe('the chat’s price list problem (Tradeloom’s own)', () => {
  const problem = (data: Partial<EmailData['chat_price_list_problem']> = {}) =>
    renderEmail(
      {
        kind: 'chat_price_list_problem',
        data: {
          shopName: 'Fix Shop',
          reason: 'read',
          removing: 0,
          existing: 0,
          ...data,
        },
      },
      TRADELOOM_TEXTS.chat_price_list_problem,
      TRADELOOM_SENDER,
      'https://app.example',
    );

  it('says why the prices were not updated and links to the list', () => {
    const email = problem();
    expect(email.subject).toBe(
      "Fix Shop: the chat's price list was not updated",
    );
    expect(email.text).toContain('could not read your price list');
    expect(email.text).toContain(
      'https://app.example/chat?tab=knowledge#chat-price-list',
    );
  });

  it('names the services a held list would remove', () => {
    const email = problem({
      reason: 'wouldRemove',
      removing: 1200,
      existing: 1237,
    });
    expect(email.text).toContain(
      "would remove 1,200 of the chat's 1,237 services",
    );
  });
});
