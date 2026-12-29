import { sourcesOf } from './knowledge-search';

describe('sourcesOf', () => {
  it('counts a chat-only shop’s own services as services, so the tools are the same for every plan', () => {
    expect(sourcesOf('service')).toEqual(['service', 'chat_service']);
    // A service type's FAQ entries are questions and answers too
    expect(sourcesOf('faq')).toEqual(['faq', 'service_type_faq']);
    expect(sourcesOf('location')).toEqual(['location']);
  });
});
