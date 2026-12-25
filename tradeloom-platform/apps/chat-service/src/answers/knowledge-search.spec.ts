import { sourcesOf } from './knowledge-search';

describe('sourcesOf', () => {
  it('counts a chat-only shop’s own services as services, so the tools are the same for every plan', () => {
    expect(sourcesOf('service')).toEqual(['service', 'chat_service']);
    expect(sourcesOf('faq')).toEqual(['faq']);
    expect(sourcesOf('location')).toEqual(['location']);
  });
});
