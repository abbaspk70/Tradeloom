import { describe, expect, it } from 'vitest';
import { deletionText, retentionForm, retentionFromForm } from './retention-form';

const settings = {
  rejectedSignupDays: null,
  endedShopMonths: 12,
  tradeInClosedMonths: 3,
  tradeInOpenMonths: null,
  updatedAt: '2026-12-01T00:00:00.000Z',
  takesEffectAt: null,
  upcoming: [],
  upcomingTotal: 0,
};

describe('retentionForm', () => {
  it('shows never as an empty field and reads it back as null', () => {
    const form = retentionForm(settings);
    expect(form).toEqual({
      rejectedSignupDays: '',
      endedShopMonths: '12',
      tradeInClosedMonths: '3',
      tradeInOpenMonths: '',
    });
    expect(retentionFromForm({ ...form, rejectedSignupDays: ' 30 ' })).toEqual({
      data: { rejectedSignupDays: 30, endedShopMonths: 12, tradeInClosedMonths: 3, tradeInOpenMonths: null },
    });
  });

  it('refuses what the API would refuse, naming the field', () => {
    const form = retentionForm(settings);
    expect(retentionFromForm({ ...form, tradeInClosedMonths: '' })).toEqual({
      error: "Erase a trade-in customer's details after: a number of months is needed",
    });
    for (const value of ['0', '1.5', 'abc', '121']) {
      expect(retentionFromForm({ ...form, endedShopMonths: value })).toHaveProperty('error');
    }
    expect(retentionFromForm({ ...form, rejectedSignupDays: '366' })).toHaveProperty('error');
  });
});

describe('deletionText', () => {
  it('names the reason and the time on the shop’s clock, or the next run when due', () => {
    const shop = { tenantId: 't1', name: 'Shop', reason: 'ended_shop' as const, deletesAt: '2027-01-10T23:30:00.000Z' };
    expect(deletionText(shop, new Date('2027-01-01T00:00:00Z'))).toEqual({
      reason: 'Plan ended',
      when: '11 Jan 2027, 00:30',
    });
    expect(deletionText(shop, new Date('2027-01-11T00:00:00Z')).when).toBe('At the next run (within 6 hours)');
  });
});
