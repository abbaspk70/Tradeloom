import { describe, expect, it } from 'vitest';
import { EMAIL_PLACEHOLDERS, type EmailKind } from '@tradeloom/contracts';
import { MESSAGES } from '@/i18n/messages';
import { emailFormSchema, insertPlaceholder, placeholderMessage } from './email-placeholders';

type Tree = { [key: string]: string | Tree };
const lookup = (tree: Tree, path: string): unknown =>
  path.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' ? (node as Tree)[key] : undefined), tree);

describe('placeholderMessage', () => {
  it('names the general message, or the kind’s own where a name means something else', () => {
    expect(placeholderMessage('trade_in_returned_pickup', 'shop_address')).toBe('placeholderText.shop_address');
    expect(placeholderMessage('chat_booking_confirmed', 'shop_address')).toBe('placeholderOverride.chat_booking_confirmed.shop_address');
  });

  it('has a message for every placeholder of every email, in every language', () => {
    const missing = Object.entries(MESSAGES).flatMap(([language, messages]) =>
      Object.entries(EMAIL_PLACEHOLDERS).flatMap(([kind, names]) =>
        Object.keys(names)
          .map((name) => `settings.emails.${placeholderMessage(kind as EmailKind, name)}`)
          .filter((key) => typeof lookup(messages as Tree, key) !== 'string')
          .map((key) => `${language}: ${key}`),
      ),
    );
    expect(missing).toEqual([]);
  });

  it('has a name for every email', () => {
    for (const messages of Object.values(MESSAGES)) {
      for (const kind of Object.keys(EMAIL_PLACEHOLDERS)) {
        expect(typeof lookup(messages as Tree, `settings.emails.kinds.${kind}`)).toBe('string');
      }
    }
  });
});

describe('emailFormSchema', () => {
  const schema = emailFormSchema('trade_in_request_received', (names) => `missing ${names}`);
  const issues = (form: { subject: string; body: string }) => {
    const checked = schema.safeParse(form);
    return checked.success ? [] : checked.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  };

  it('takes a text with this email’s placeholders', () => {
    expect(issues({ subject: 'Ärende {number}', body: 'Hej {first_name}' })).toEqual([]);
  });

  it('names a placeholder the email lacks on its field', () => {
    expect(issues({ subject: 'Hej', body: 'Tid: {booked_time} {lead_name}' })).toEqual(['body: missing {booked_time}, {lead_name}']);
  });

  it('refuses an empty subject through the contract', () => {
    expect(issues({ subject: '  ', body: 'Hej' }).map((issue) => issue.split(':')[0])).toEqual(['subject']);
  });
});

describe('insertPlaceholder', () => {
  it('puts the placeholder in place of the selection and the cursor after it', () => {
    expect(insertPlaceholder('Hej vän!', 4, 7, 'first_name')).toEqual({ text: 'Hej {first_name}!', cursor: 16 });
    expect(insertPlaceholder('', 0, 0, 'number')).toEqual({ text: '{number}', cursor: 8 });
  });
});
