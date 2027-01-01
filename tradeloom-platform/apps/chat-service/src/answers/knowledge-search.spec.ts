import type { PrismaService } from '@app/shared';
import { KnowledgeSearch, sourcesOf, wordWeights } from './knowledge-search';

describe('sourcesOf', () => {
  it('counts a chat-only shop’s own services as services, so the tools are the same for every plan', () => {
    expect(sourcesOf('service')).toEqual(['service', 'chat_service']);
    // A service type's FAQ entries are questions and answers too, and the shop's web pages
    // hold its terms
    expect(sourcesOf('faq')).toEqual([
      'faq',
      'service_type_faq',
      'trade_in_faq',
      'web_page',
    ]);
    // The trade-in FAQ is found with the trade-in prices too
    expect(sourcesOf('trade_in')).toEqual(['trade_in', 'trade_in_faq']);
    expect(sourcesOf('location')).toEqual(['location']);
  });
});

describe('KnowledgeSearch.basics', () => {
  it('puts the trade-in pages’ answers in the instructions with the shop’s own, for one shop', async () => {
    const findMany = jest.fn().mockResolvedValue([
      { sourceType: 'faq', title: 'Drop-in?', body: 'Ja.' },
      {
        sourceType: 'trade_in_faq',
        title: 'Trade-in: Vad händer om slutpriset blir lägre?',
        body: 'Vi kontaktar dig.',
      },
    ]);
    const search = new KnowledgeSearch({
      chatKnowledge: { findMany },
    } as unknown as PrismaService);
    expect(await search.basics('t1')).toHaveLength(2);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 't1',
          sourceType: { in: ['business', 'location', 'faq', 'trade_in_faq'] },
        },
      }),
    );
  });

  it('puts the home page’s opening first when the shop has no business profile', async () => {
    const findMany = jest
      .fn()
      .mockResolvedValueOnce([
        { sourceType: 'location', title: 'Butik', body: 'Adress: Gatan 1' },
      ])
      .mockResolvedValueOnce([
        {
          sourceType: 'web_page',
          title: 'Web page: Priser (part 1 of 2)',
          body: 'Page: https://www.example.se/priser/\nSkärmbyte 999 kr',
        },
        {
          sourceType: 'web_page',
          title: 'Web page: Example – vi lagar datorer (part 1 of 3)',
          body: 'Page: https://www.example.se/\nVi lagar datorer och mobiler.',
        },
      ]);
    const search = new KnowledgeSearch({
      chatKnowledge: { findMany },
    } as unknown as PrismaService);
    const basics = await search.basics('t1');
    expect(basics.map((fact) => fact.title)).toEqual([
      'Web page: Example – vi lagar datorer (part 1 of 3)',
      'Butik',
    ]);
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 't1',
          sourceType: 'web_page',
          sourceId: { endsWith: ':1' },
        },
      }),
    );
  });

  it('leaves the home page out when the business profile describes the shop', async () => {
    const findMany = jest
      .fn()
      .mockResolvedValue([
        { sourceType: 'business', title: 'PhoneNeed', body: 'Vi lagar' },
      ]);
    const search = new KnowledgeSearch({
      chatKnowledge: { findMany },
    } as unknown as PrismaService);
    expect(await search.basics('t1')).toHaveLength(1);
    expect(findMany).toHaveBeenCalledTimes(1);
  });
});

describe('wordWeights', () => {
  it('counts a word most facts hold little and a rare one much, never below zero', () => {
    // 100 facts: "iphone" in 90, "garanti" in 2, "kvantfysik" in none
    const [iphone, garanti, none] = wordWeights(100, [90, 2, 0]);
    expect(iphone).toBeCloseTo(Math.log(101 / 91));
    expect(garanti).toBeCloseTo(Math.log(101 / 3));
    expect(garanti / iphone).toBeGreaterThan(30);
    expect(none).toBeGreaterThan(garanti);
    // A word in every fact counts nothing, but its facts are still results (raw > 0)
    expect(wordWeights(10, [10])).toEqual([0]);
    expect(wordWeights(0, [0])).toEqual([0]);
  });
});
