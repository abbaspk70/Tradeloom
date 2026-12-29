import { describe, expect, it } from 'vitest';
import { placeholderList, serviceTypeFaqRows, tradeInFaqRows } from './chat-shared-faq';

const entry = (question: string, answer: string) => ({ question, answer });

describe('serviceTypeFaqRows', () => {
  it('lists an entry several active types share once, naming them, and marks what is left out', () => {
    const rows = serviceTypeFaqRows([
      { name: 'Cleaning', isActive: true, faq: [entry('Do I need to book?', 'No.'), entry('Price?', '{price}')] },
      { name: 'Painting', isActive: true, faq: [entry('Do I need to book?', 'No.'), entry('', 'empty')] },
      { name: 'Old', isActive: false, faq: [entry('Hidden?', 'Yes.')] },
    ]);
    expect(rows).toEqual([
      { question: 'Do I need to book?', answer: 'No.', on: ['Cleaning', 'Painting'], leftOutBy: [] },
      { question: 'Price?', answer: '{price}', on: ['Cleaning'], leftOutBy: ['price'] },
    ]);
  });

  it('uses entries naming only the type and the item', () => {
    const [row] = serviceTypeFaqRows([
      { name: 'Cleaning', isActive: true, faq: [entry('How long does {template_name} take?', 'Depends on {entity_name}.')] },
    ]);
    expect(row.leftOutBy).toEqual([]);
  });
});

describe('tradeInFaqRows', () => {
  it('leaves out an entry with one device’s price and lists a duplicate once', () => {
    const rows = tradeInFaqRows([
      entry('What do I get for my {entity_name}?', 'Up to {max_price}.'),
      entry('How do I send it?', 'By post.'),
      entry('How do I send it?', 'By post.'),
    ]);
    expect(rows.map((row) => row.leftOutBy)).toEqual([['max_price'], []]);
  });
});

describe('placeholderList', () => {
  it('writes the placeholders as the shop does', () => {
    expect(placeholderList(['price'])).toBe('{price}');
    expect(placeholderList(['price', 'duration', 'warranty'])).toBe('{price}, {duration} and {warranty}');
  });
});
