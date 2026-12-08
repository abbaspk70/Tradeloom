import { describe, expect, it } from 'vitest';
import { formToUpdate, requestToForm } from './trade-in-request';
import type { TradeInRequest } from '@/types';

const request: TradeInRequest = {
  id: 'r1',
  number: 1001,
  status: 'received',
  customerName: 'Anna',
  email: 'anna@example.com',
  payoutMethod: 'swish',
  deviceCount: 2,
  offerTotal: 6000,
  finalTotal: null,
  createdAt: '2026-12-06T10:00:00.000Z',
  erasedAt: null,
  phone: '070',
  street: 'Gatan 1',
  postalCode: '11122',
  city: 'Stockholm',
  shopifyCustomerId: null,
  payout: { swishNumber: '070' },
  note: null,
  customerNote: null,
  returnMethod: null,
  closedAt: null,
  erasesAt: null,
  updatedAt: '2026-12-06T10:00:00.000Z',
  devices: [
    {
      id: 'd1',
      entityId: 'e1',
      deviceName: 'iPhone 15',
      storage: '128 GB',
      attributes: [],
      answers: [],
      basePrice: 3450,
      offer: 3100,
      finalPrice: null,
    },
    {
      id: 'd2',
      entityId: 'e2',
      deviceName: 'iPhone 13',
      storage: null,
      attributes: [],
      answers: [],
      basePrice: 3000,
      offer: 2900,
      finalPrice: 2500,
    },
  ],
};

describe('formToUpdate', () => {
  it('sends nothing when nothing changed', () => {
    expect(formToUpdate(request, requestToForm(request))).toEqual({});
  });

  it('sends the changed status, note and final prices only; an empty price clears it', () => {
    const form = {
      ...requestToForm(request),
      status: 'checked' as const,
      note: 'Skärmen spräckt',
      finalPrices: { d1: '2 900', d2: '' },
    };
    expect(formToUpdate(request, form)).toEqual({
      status: 'checked',
      note: 'Skärmen spräckt',
      devices: [
        { id: 'd1', finalPrice: 2900 },
        { id: 'd2', finalPrice: null },
      ],
    });
  });

  it('clears an emptied note and refuses a final price that is not a number', () => {
    const noted = { ...request, note: 'old' };
    expect(formToUpdate(noted, { ...requestToForm(noted), note: '  ' })).toEqual({ note: null });
    expect(formToUpdate(request, { ...requestToForm(request), finalPrices: { d1: 'abc', d2: '2500' } })).toBe(
      'iPhone 15: the final price is a number of kronor',
    );
  });
});

describe('notifying the customer', () => {
  it('notifies by default when the new status emails, and never for checked or an unchanged status', () => {
    const form = { ...requestToForm(request), status: 'device_arrived' as const };
    expect(formToUpdate(request, form)).toEqual({ status: 'device_arrived', notifyCustomer: true });
    expect(formToUpdate(request, { ...form, notifyCustomer: false })).toEqual({ status: 'device_arrived' });
    expect(formToUpdate(request, { ...form, status: 'checked' })).toEqual({ status: 'checked' });
    expect(formToUpdate(request, requestToForm(request))).toEqual({});
  });

  it('needs every final price before notifying a final price', () => {
    const form = { ...requestToForm(request), status: 'final_price' as const };
    expect(formToUpdate(request, form)).toBe('iPhone 15: enter the final price before notifying the customer');
    expect(formToUpdate(request, { ...form, notifyCustomer: false })).toEqual({ status: 'final_price' });
    expect(formToUpdate(request, { ...form, finalPrices: { d1: '3100', d2: '2500' } })).toEqual({
      status: 'final_price',
      notifyCustomer: true,
      devices: [{ id: 'd1', finalPrice: 3100 }],
    });
  });

  it('needs the return method before notifying a return, and sends the note to the customer', () => {
    const form = { ...requestToForm(request), status: 'returned' as const, customerNote: 'Spricka' };
    expect(formToUpdate(request, form)).toBe('Choose how the device goes back before notifying the customer');
    expect(formToUpdate(request, { ...form, returnMethod: 'pickup' })).toEqual({
      status: 'returned',
      notifyCustomer: true,
      customerNote: 'Spricka',
      returnMethod: 'pickup',
    });
  });
});
