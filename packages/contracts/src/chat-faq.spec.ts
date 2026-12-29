import { chatFaqLeftOutBy } from './chat-faq';

describe('chatFaqLeftOutBy', () => {
  it('uses a service type entry naming only the type and the item', () => {
    expect(
      chatFaqLeftOutBy(
        'service_type',
        'Hur lång tid tar {template_name}?',
        'Det beror på {entity_name}.',
      ),
    ).toEqual([]);
  });

  it('names the values of one record that leave an entry out', () => {
    expect(
      chatFaqLeftOutBy(
        'service_type',
        'Vad kostar det?',
        '{price}, klart på {duration}, {price}.',
      ),
    ).toEqual(['price', 'duration']);
    expect(
      chatFaqLeftOutBy('service_type', 'Färg?', '{attribute.color}'),
    ).toEqual(['attribute.color']);
  });

  it('allows a trade-in entry only the item', () => {
    expect(
      chatFaqLeftOutBy(
        'trade_in',
        'Vad får jag för min {entity_name}?',
        'Upp till {max_price}.',
      ),
    ).toEqual(['max_price']);
    expect(chatFaqLeftOutBy('trade_in', 'Om {template_name}', 'Ja.')).toEqual([
      'template_name',
    ]);
    expect(
      chatFaqLeftOutBy('trade_in', 'Hur skickar jag?', 'Med post.'),
    ).toEqual([]);
  });
});
