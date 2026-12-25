import {
  tradeInEstimate,
  TradeInEstimateDataSchema,
} from './trade-in-estimate';
import type { TradeInEstimateData } from '../knowledge/facts';

const data: TradeInEstimateData = {
  locale: 'sv-SE',
  currency: 'SEK',
  roundingStep: 10,
  storageLabel: 'Lagring',
  prices: [
    { storage: '256 GB', price: 750 },
    { storage: '128 GB', price: 600 },
  ],
  questions: [
    {
      label: 'Skärmens skick',
      multiple: false,
      answers: [
        { label: 'Som ny', percent: 0 },
        { label: 'Sprucken', percent: 35 },
      ],
    },
    {
      label: 'Sidor och baksida',
      multiple: false,
      answers: [
        { label: 'Som ny', percent: 0 },
        { label: 'Små repor', percent: 5 },
      ],
    },
    {
      label: 'Funktionsfel',
      multiple: true,
      answers: [
        { label: 'Nej', percent: 0 },
        { label: 'Kamera', percent: 20 },
        { label: 'Laddning', percent: 15 },
      ],
    },
  ],
};
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');
const all = (screen: string, back: string, ...faults: string[]) => [
  { question: 'Skärmens skick', answer: screen },
  { question: 'Sidor och baksida', answer: back },
  ...faults.map((answer) => ({ question: 'Funktionsfel', answer })),
];

describe('tradeInEstimate', () => {
  it('computes the offer as the store does: base price minus the answers, rounded down', () => {
    const text = plain(
      tradeInEstimate('iPhone 13', data, {
        language: 'Swedish',
        storage: '256 GB',
        answers: all('Sprucken', 'Små repor', 'Nej'),
      }),
    );
    // 750 × (1 − 0.40) = 450
    expect(text).toContain(
      'Estimate for iPhone 13 256 GB: 450 kr (up to 750 kr for one without faults; the answers take off 40 %).',
    );
    expect(text).toContain('final price is set when the shop has checked');
  });

  it('adds up several answers where the question takes them, rounding down to the step', () => {
    const text = plain(
      tradeInEstimate(
        'iPhone 13',
        { ...data, roundingStep: 1 },
        {
          language: 'Swedish',
          storage: '128gb',
          answers: all('som ny', 'Som ny.', 'Kamera', 'Laddning'),
        },
      ),
    );
    // 600 × (1 − 0.35) = 390; "128gb" and "som ny" match their labels
    expect(text).toContain('Estimate for iPhone 13 128 GB: 390 kr');
    const zero = tradeInEstimate(
      'x',
      { ...data, prices: [{ storage: null, price: 100 }] },
      {
        language: 'Swedish',
        storage: null,
        answers: all('Sprucken', 'Små repor', 'Kamera', 'Laddning'),
      },
    );
    // 100 × (1 − 0.75) = 25, rounded down to the step of 10
    expect(plain(zero)).toContain('Estimate for x: 20 kr');
  });

  it('asks for what is missing, with the choices, instead of guessing', () => {
    const text = tradeInEstimate('iPhone 13', data, {
      language: 'Swedish',
      storage: null,
      answers: [{ question: 'Skärmens skick', answer: 'Som ny' }],
    });
    expect(text).toMatch(/^No estimate yet/);
    expect(text).toContain('- Lagring: 256 GB / 128 GB');
    expect(text).toContain('- Sidor och baksida: Som ny / Små repor');
    expect(text).toContain(
      '- Funktionsfel (one or more): Nej / Kamera / Laddning',
    );
    expect(text).not.toContain('- Skärmens skick');
    expect(text).not.toContain('kr');
  });

  it('names answers that are not among the choices, and a second answer to a one-answer question', () => {
    const text = tradeInEstimate('iPhone 13', data, {
      language: 'Swedish',
      storage: '512 GB',
      answers: [
        ...all('Lite repig', 'Som ny', 'Nej'),
        { question: 'Sidor och baksida', answer: 'Små repor' },
        { question: 'Färg', answer: 'Blå' },
      ],
    });
    expect(text).toContain('Lagring "512 GB"');
    expect(text).toContain('"Lite repig" for Skärmens skick');
    expect(text).toContain('several answers for Sidor och baksida');
    expect(text).toContain('the question "Färg"');
  });

  it('names the visitor’s language in its reply, since the answer words are the shop’s', () => {
    const answers = all('Sprucken', 'Små repor', 'Nej');
    expect(
      tradeInEstimate('iPhone 13', data, {
        language: 'English',
        storage: '256 GB',
        answers,
      }),
    ).toMatch(/Reply in English\.$/);
    expect(
      tradeInEstimate('iPhone 13', data, {
        language: 'English',
        storage: null,
        answers,
      }),
    ).toMatch(/Reply in English\.$/);
    expect(
      tradeInEstimate('iPhone 13', data, {
        language: null,
        storage: '256 GB',
        answers,
      }),
    ).toMatch(/Reply in the visitor's language\.$/);
  });

  it('reads stored data only in its shape', () => {
    expect(TradeInEstimateDataSchema.safeParse(data).success).toBe(true);
    expect(TradeInEstimateDataSchema.safeParse({ prices: 'x' }).success).toBe(
      false,
    );
  });
});
