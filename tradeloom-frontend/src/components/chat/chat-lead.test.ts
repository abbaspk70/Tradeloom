import { describe, expect, it } from 'vitest';
import { leadContactLinks, leadReasonKey, locationName } from './chat-lead';

describe('leadReasonKey', () => {
  it('names the known reasons and the form opened without one', () => {
    expect(leadReasonKey('not_in_facts')).toBe('not_in_facts');
    expect(leadReasonKey('booking')).toBe('booking');
    expect(leadReasonKey(null)).toBe('opened_form');
  });

  it('has no key for an unknown reason (shown as it is)', () => {
    expect(leadReasonKey('new_reason')).toBeNull();
  });
});

describe('leadContactLinks', () => {
  it('links the email and the phone number without spaces or dashes', () => {
    expect(leadContactLinks({ email: 'ada@example.test', phone: '+46 70-123 45 67' })).toEqual([
      { label: 'ada@example.test', href: 'mailto:ada@example.test' },
      { label: '+46 70-123 45 67', href: 'tel:+46701234567' },
    ]);
  });

  it('gives only what the visitor left', () => {
    expect(leadContactLinks({ email: null, phone: '070 123' })).toEqual([{ label: '070 123', href: 'tel:070123' }]);
  });
});

describe('locationName', () => {
  const locations = [
    { id: 'a', name: 'Vasastan' },
    { id: 'b', name: 'Södermalm' },
  ];
  it('names the lead’s location, nothing without one or once it is gone', () => {
    expect(locationName(locations, 'b')).toBe('Södermalm');
    expect(locationName(locations, null)).toBeNull();
    expect(locationName(locations, 'removed')).toBeNull();
  });
});
