import { placeholdersIn } from '@app/shared';
import { renderEmail } from './render-email';
import {
  TRADELOOM_LANGUAGES,
  languageOfLocale,
  tradeloomSender,
  weekName,
} from './tradeloom';

const APP = 'https://app.example.test';
const sv = tradeloomSender('sv', { website: null, email: null });
const SV = TRADELOOM_LANGUAGES.sv.texts;
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('Tradeloom’s own emails in every language', () => {
  it('has every email with the same placeholders as English', () => {
    const english = TRADELOOM_LANGUAGES.en.texts;
    const names = (text: { subject: string; body: string }) =>
      placeholdersIn(`${text.subject}\n${text.body}`).sort();
    for (const [language, { texts }] of Object.entries(TRADELOOM_LANGUAGES)) {
      expect(Object.keys(texts).sort()).toEqual(Object.keys(english).sort());
      for (const [kind, text] of Object.entries(texts)) {
        const own = english[kind as keyof typeof english];
        expect({ language, kind, names: names(text) }).toEqual({
          language,
          kind,
          names: names(own),
        });
      }
    }
  });

  it('takes the shop’s language from its business profile', () => {
    expect(languageOfLocale('sv-SE')).toBe('sv');
    expect(languageOfLocale('en-GB')).toBe('en');
    expect(sv.locale).toBe('sv-SE');
  });

  it('writes the weekly summary in Swedish: counts, month and week', () => {
    const email = renderEmail(
      {
        kind: 'chat_weekly_summary',
        data: {
          shopName: 'Fixbutiken',
          from: '2026-12-21',
          to: '2026-12-27',
          conversations: 1,
          answered: 3,
          notAnswered: 2,
          leads: 2,
          booked: 1,
          month: '2026-12',
          messages: 1200,
          allowance: 2000,
        },
      },
      SV.chat_weekly_summary,
      sv,
      APP,
    );
    expect(email.subject).toBe(
      'Fixbutiken: din chatt förra veckan (21–27 december 2026)',
    );
    const text = plain(email.text);
    expect(text).toContain('1 konversation, 3 svar');
    expect(text).toContain('2 förfrågningar kom in, 1 bokning bekräftade.');
    expect(text).toContain('2 frågor hade inget svar');
    expect(text).toContain(
      'Hittills i december 2026: 1 200 av 2 000 meddelanden.',
    );
    expect(email.html).toContain('<html lang="sv">');
  });

  it('writes a price change in Swedish, with the interval and the date', () => {
    const email = renderEmail(
      {
        kind: 'billing_price_change',
        data: {
          shopName: 'Fixbutiken',
          planName: 'Chat',
          currency: 'SEK',
          interval: 'year',
          from: 495000,
          to: 549500,
          movesAt: '2027-02-01T10:00:00.000Z',
        },
      },
      SV.billing_price_change,
      sv,
      APP,
    );
    expect(email.subject).toBe(
      'Fixbutiken: priset för Chat ändras 1 februari 2027',
    );
    expect(plain(email.text)).toContain(
      'kostar Chat för Fixbutiken 5 495 kr per år exkl. moms, i stället för 4 950 kr',
    );
  });

  it('says why a plan ended in Swedish', () => {
    const email = renderEmail(
      {
        kind: 'billing_access_ended',
        data: {
          shopName: 'Fixbutiken',
          planName: 'Chat',
          reason: 'trial',
          deletesAt: '2027-06-30T12:00:00.000Z',
        },
      },
      SV.billing_access_ended,
      sv,
      APP,
    );
    expect(email.text).toContain(
      'Provperioden av Chat för Fixbutiken har slutat utan att något paket valdes.',
    );
    expect(email.text).toContain(
      'sparar ditt företags uppgifter till 30 juni 2027',
    );
  });

  it('names an invitation’s inviter in the language when the name is missing', () => {
    const email = renderEmail(
      {
        kind: 'team_invite',
        data: {
          shopName: 'Fixbutiken',
          inviterName: '',
          firstName: 'Kim',
          token: 't',
        },
      },
      SV.team_invite,
      sv,
      APP,
    );
    expect(email.subject).toBe(
      'En administratör har bjudit in dig till Fixbutiken i Tradeloom',
    );
  });

  it('names a week with Swedish month names', () => {
    expect(weekName('2026-12-28', '2027-01-03', 'sv-SE')).toBe(
      '28 december 2026 – 3 januari 2027',
    );
  });
});
