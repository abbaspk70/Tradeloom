import { replyAsText } from './chat-lead';

describe('replyAsText', () => {
  it('shows the bot’s links as words with their address, and drops its bold marks', () => {
    expect(
      replyAsText(
        '- [Skal iPhone 15](https://phoneneed.se/products/skal) – **219 kr**\nSe [alla träffar](https://phoneneed.se/search?q=skal&type=product).',
      ),
    ).toBe(
      '- Skal iPhone 15 (https://phoneneed.se/products/skal) – 219 kr\nSe alla träffar (https://phoneneed.se/search?q=skal&type=product).',
    );
    expect(replyAsText('Pris: 499 kr, se https://x.example/a')).toBe(
      'Pris: 499 kr, se https://x.example/a',
    );
  });
});
