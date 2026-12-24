import { describe, expect, it } from 'vitest';
import { chatSnippet, originsFromText } from './chat-snippet';

describe('chatSnippet', () => {
  it('points at the widget on Tradeloom’s address, the API at the same origin', () => {
    expect(chatSnippet('https://app.example.com', '/api', 'tl_chat_abc')).toBe(
      '<script src="https://app.example.com/chat-widget.js" data-key="tl_chat_abc" async></script>',
    );
  });

  it('names the API when it is elsewhere (development)', () => {
    expect(chatSnippet('http://127.0.0.1:4010', 'http://127.0.0.1:4900/api/', 'tl_chat_abc')).toBe(
      '<script src="http://127.0.0.1:4010/chat-widget.js" data-key="tl_chat_abc" data-api="http://127.0.0.1:4900/api" async></script>',
    );
  });
});

describe('originsFromText', () => {
  it('takes one website per line, also comma or space separated, without blanks', () => {
    expect(originsFromText(' https://a.se\n\nhttps://b.se, https://c.se ')).toEqual([
      'https://a.se',
      'https://b.se',
      'https://c.se',
    ]);
    expect(originsFromText('  ')).toEqual([]);
  });
});
