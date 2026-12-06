import type { TradeInDevice } from '@app/shared';
import { priceDevice } from './priced-device';

const DEVICE: TradeInDevice = {
  roundingStep: 50,
  attributes: [
    {
      key: 'color',
      label: 'Färg',
      values: [
        { value: 'black', label: 'Black' },
        { value: 'blue', label: 'Blue' },
      ],
    },
  ],
  storageLabel: 'Lagring',
  prices: [
    { attributeValueId: 'size-128', storage: '128 GB', price: 4200 },
    { attributeValueId: 'size-256', storage: '256 GB', price: 4600 },
  ],
  questions: [
    {
      key: 'screen',
      label: 'Skärmens skick',
      multiple: false,
      answers: [
        { key: 'perfect', label: 'Perfekt', percent: 0 },
        { key: 'scratches', label: 'Repor', percent: 10 },
      ],
    },
    {
      key: 'extras',
      label: 'Tillbehör saknas',
      multiple: true,
      answers: [
        { key: 'none', label: 'Inget', percent: 0 },
        { key: 'box', label: 'Kartong', percent: 2 },
        { key: 'cable', label: 'Kabel', percent: 3 },
      ],
    },
  ],
};

const input = (over: object = {}) => ({
  device: 'iphone-15-pro',
  storage: 'size-256',
  attributes: { color: 'blue' },
  answers: { screen: 'scratches', extras: ['box', 'cable'] },
  ...over,
});

describe('priceDevice', () => {
  it('prices the chosen size minus every chosen answer, rounded down to the step', () => {
    // 4600 × (1 − 15 %) = 3910 → 3900
    expect(priceDevice('iPhone 15 Pro', DEVICE, input())).toEqual({
      storage: '256 GB',
      attributes: [{ label: 'Färg', value: 'Blue' }],
      answers: [
        { question: 'Skärmens skick', answers: ['Repor'], percent: 10 },
        {
          question: 'Tillbehör saknas',
          answers: ['Kartong', 'Kabel'],
          percent: 5,
        },
      ],
      basePrice: 4600,
      offer: 3900,
    });
  });

  it('takes a single key for a several-answer question and counts a repeated key once', () => {
    const priced = priceDevice(
      'iPhone 15 Pro',
      DEVICE,
      input({ answers: { screen: 'perfect', extras: ['box', 'box'] } }),
    );
    expect(priced).toMatchObject({ offer: 4500 });
  });

  it('prices a device with one price when no size is sent', () => {
    const onePrice = {
      ...DEVICE,
      storageLabel: null,
      prices: [{ attributeValueId: null, storage: null, price: 1000 }],
    };
    expect(
      priceDevice(
        'iPhone 6s',
        onePrice,
        input({
          storage: null,
          answers: { screen: 'perfect', extras: 'none' },
        }),
      ),
    ).toMatchObject({ storage: null, basePrice: 1000, offer: 1000 });
  });

  it('refuses what the device does not offer', () => {
    expect(priceDevice('X', DEVICE, input({ storage: 'size-1tb' }))).toBe(
      'X: choose one of its Lagring',
    );
    expect(
      priceDevice('X', DEVICE, input({ attributes: { color: 'red' } })),
    ).toBe('X: choose its Färg');
    expect(priceDevice('X', DEVICE, input({ attributes: {} }))).toBe(
      'X: choose its Färg',
    );
    expect(
      priceDevice(
        'X',
        DEVICE,
        input({ answers: { screen: 'cracked', extras: 'none' } }),
      ),
    ).toBe('X: an answer to "Skärmens skick" is not offered');
    expect(
      priceDevice(
        'X',
        DEVICE,
        input({
          answers: { screen: 'perfect', extras: 'none', battery: 'ok' },
        }),
      ),
    ).toBe('X: "battery" is not asked for this device');
  });

  it('refuses an unanswered question and two answers to a one-answer question', () => {
    expect(
      priceDevice('X', DEVICE, input({ answers: { screen: 'perfect' } })),
    ).toBe('X: answer "Tillbehör saknas"');
    expect(
      priceDevice(
        'X',
        DEVICE,
        input({
          answers: { screen: ['perfect', 'scratches'], extras: 'none' },
        }),
      ),
    ).toBe('X: "Skärmens skick" takes one answer');
  });
});
