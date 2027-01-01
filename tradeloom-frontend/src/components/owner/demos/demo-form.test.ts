import { describe, expect, it } from 'vitest';
import {
  demoFormSchema,
  demoLinkUrl,
  demoState,
  handOverForm,
  handOverFormSchema,
  storeNote,
  suggestionsForm,
  toDemoRequest,
  toSuggestionsRequest,
} from './demo-form';

describe('the New demo form', () => {
  it('sends an empty name as none, so the website’s host names the shop', () => {
    expect(toDemoRequest({ website: ' https://example.se ', name: '  ' })).toEqual({ website: 'https://example.se', name: null });
    expect(toDemoRequest({ website: 'https://example.se', name: 'Exempel' }).name).toBe('Exempel');
  });

  it('refuses an address that is not https', () => {
    expect(demoFormSchema.safeParse({ website: 'http://example.se', name: '' }).success).toBe(false);
    expect(demoFormSchema.safeParse({ website: 'https://', name: '' }).success).toBe(false);
    expect(demoFormSchema.safeParse({ website: 'https://example.se', name: '' }).success).toBe(true);
  });
});

describe('the Hand over form', () => {
  it('needs an email and both names', () => {
    expect(handOverFormSchema.safeParse(handOverForm('chat')).success).toBe(false);
    expect(handOverFormSchema.safeParse({ email: 'anna@example.test', firstName: 'Anna', lastName: 'S', plan: 'chat' }).success).toBe(true);
  });
});

describe('demoState', () => {
  const now = new Date('2027-01-10T12:00:00Z');

  it('counts the days until the demo is deleted', () => {
    expect(demoState({ demoUntil: '2027-01-20T10:00:00Z', handOver: null }, now)).toEqual({ key: 'demo', daysLeft: 10 });
    expect(demoState({ demoUntil: '2027-01-01T10:00:00Z', handOver: null }, now)).toEqual({ key: 'demo', daysLeft: 0 });
  });

  it('waits for an open hand-over, and says when it ran out', () => {
    expect(demoState({ demoUntil: '2027-01-20T10:00:00Z', handOver: { email: 'a@example.test', expiresAt: '2027-01-15T10:00:00Z' } }, now).key).toBe('handedOver');
    expect(demoState({ demoUntil: '2027-01-20T10:00:00Z', handOver: { email: 'a@example.test', expiresAt: '2027-01-09T10:00:00Z' } }, now).key).toBe('handOverExpired');
  });
});

describe('storeNote', () => {
  it('names the store whose products are searched, else nothing', () => {
    expect(storeNote('shopify')).toBe('; it searches the Shopify store’s products live');
    expect(storeNote(null)).toBe('');
  });
});

describe('the demo link', () => {
  it('offers the saved questions in four fields and sends the filled ones', () => {
    const form = suggestionsForm(['Vad kostar skärmbyte?']);
    expect(form.questions).toEqual(['Vad kostar skärmbyte?', '', '', '']);
    expect(toSuggestionsRequest({ questions: [' Öppettider? ', '', 'Garanti?', ''] })).toEqual({ suggestions: ['Öppettider?', 'Garanti?'] });
  });

  it('puts the secret in the address’s fragment', () => {
    expect(demoLinkUrl('https://app.example', 'abc')).toBe('https://app.example/prova#abc');
  });
});
