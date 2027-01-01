import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ChatKnowledgeSource } from '@prisma/client';
import { MAX_CHAT_WEB_PAGES, PrismaService } from '@app/shared';

/** At most this many facts per search: enough for a device's services, small for the model */
export const SEARCH_RESULTS = 12;
const MAX_WORDS = 8;
// The basic facts in the instructions: a few kB, about 1 kB for phoneneed.se
export const BASICS_MAX_CHARS = 8000;
const BASIC_FACTS = 100;
// A web page fact's body starts with its address (webPageFacts): a home page's has no path
// The shop's own questions and answers before its web pages, which kind faq also finds
const FAQ_KINDS: ChatKnowledgeSource[] = [
  'faq',
  'service_type_faq',
  'trade_in_faq',
];
const FAQ_FIRST = Prisma.sql`("sourceType"::text IN (${Prisma.join(FAQ_KINDS)}))`;

const HOME_PAGE_FACT = /^Page: https:\/\/[^/\s]+\/?\n/;

export type FoundFact = {
  sourceType: ChatKnowledgeSource;
  title: string;
  body: string;
};

/**
 * The words of a search, lower case, letters and digits only (Swedish letters kept),
 * each once, at most MAX_WORDS. One-letter words are left out, except digits.
 */
export function searchWords(query: string): string[] {
  const words = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 || /\d/.test(word));
  return [...new Set(words)].slice(0, MAX_WORDS);
}

// A word as an ILIKE pattern: anywhere in the text, % and _ taken literally
const containing = (word: string) => `%${word.replace(/[\\%_]/g, '\\$&')}%`;

/**
 * How much each search word counts: ln((facts + 1) / (facts with the word + 1)), so a word
 * most facts hold ("iPhone" in a repair shop's every page title) counts little and the word
 * that tells them apart ("garanti", "post") decides the order (2027-01-01: the demos'
 * warranty and postal pages fell past the results behind every iPhone page). Never negative.
 */
export function wordWeights(
  facts: number,
  withWord: readonly number[],
): number[] {
  return withWord.map((count) =>
    Math.max(0, Math.log((facts + 1) / (count + 1))),
  );
}

/**
 * The shop's knowledge copy searched by words: a word in a fact's title counts three, in
 * its body one, times the word's weight (wordWeights: rarer words count more); a fact
 * with any word is a result; best first, and on a tie the questions and answers first ("batteribyte"
 * matches every battery service as well as "Batteribyte: När behöver jag byta batteri?",
 * which a title order put after the first 12 devices; a named device still scores more). Word parts match ("skärm" finds "Skärmbyte"), which Swedish
 * compounds need and full-text search would miss. A few thousand facts per shop at most.
 */
@Injectable()
export class KnowledgeSearch {
  constructor(private readonly prisma: PrismaService) {}

  async search(
    tenantId: string,
    query: string,
    kind?: ChatKnowledgeSource,
  ): Promise<FoundFact[]> {
    const words = searchWords(query);
    const kindFilter = kind
      ? Prisma.sql`AND "sourceType"::text IN (${Prisma.join(sourcesOf(kind))})`
      : Prisma.empty;
    if (words.length === 0) {
      // Only a kind: its first facts (the locations, the business)
      if (!kind) return [];
      return this.prisma.$queryRaw<FoundFact[]>`
        SELECT "sourceType", title, body FROM "ChatKnowledge"
        WHERE "tenantId" = ${tenantId} ${kindFilter}
        ORDER BY ${FAQ_FIRST} DESC, title LIMIT ${SEARCH_RESULTS}`;
    }
    const weights = await this.weights(tenantId, words, kindFilter);
    const points = (word: string) => Prisma.sql`
      (CASE WHEN title ILIKE ${containing(word)} THEN 3 ELSE 0 END
     + CASE WHEN body ILIKE ${containing(word)} THEN 1 ELSE 0 END)`;
    const raw = Prisma.join(words.map(points), ' + ');
    const score = Prisma.join(
      words.map(
        (word, index) =>
          Prisma.sql`${weights[index]}::float8 * ${points(word)}`,
      ),
      ' + ',
    );
    return this.prisma.$queryRaw<FoundFact[]>`
      SELECT "sourceType", title, body FROM (
        SELECT "sourceType", title, body, (${raw}) AS raw, (${score}) AS score
        FROM "ChatKnowledge"
        WHERE "tenantId" = ${tenantId} ${kindFilter}
      ) scored
      WHERE raw > 0
      ORDER BY score DESC, raw DESC, ${FAQ_FIRST} DESC, title
      LIMIT ${SEARCH_RESULTS}`;
  }

  /** Each word's weight among the facts this search looks at (the shop's, of the kind asked) */
  private async weights(
    tenantId: string,
    words: string[],
    kindFilter: Prisma.Sql,
  ): Promise<number[]> {
    const counts = Prisma.join(
      words.map(
        (word) =>
          Prisma.sql`count(*) FILTER (WHERE title ILIKE ${containing(word)} OR body ILIKE ${containing(word)})::int`,
      ),
      ', ',
    );
    const [row] = await this.prisma.$queryRaw<
      { facts: number; counts: number[] }[]
    >`
      SELECT count(*)::int AS facts, ARRAY[${counts}] AS counts
      FROM "ChatKnowledge"
      WHERE "tenantId" = ${tenantId} ${kindFilter}`;
    return wordWeights(row?.facts ?? 0, row?.counts ?? words.map(() => 0));
  }

  /**
   * A device's trade-in fact by its name, as the fact's title gives it ("iPhone 13" or
   * "Trade-in: iPhone 13", case ignored), with what the estimate computes with; null
   * when the shop has none by that name.
   */
  async tradeIn(
    tenantId: string,
    device: string,
  ): Promise<{ title: string; data: unknown } | null> {
    const name = device.trim().replace(/^trade-in:\s*/i, '');
    if (!name) return null;
    return this.prisma.chatKnowledge.findFirst({
      where: {
        tenantId,
        sourceType: 'trade_in',
        title: { equals: `Trade-in: ${name}`, mode: 'insensitive' },
      },
      select: { title: true, data: true },
    });
  }

  /**
   * The shop's business, locations, own questions and answers and its trade-in pages'
   * questions and answers (only a `trade_in` shop has them) for the instructions, up to
   * BASICS_MAX_CHARS (more stay searchable only); a fixed order, as the prompt cache
   * needs. The trade-in answers are there because a search of kind trade_in also matches
   * every device's price fact (their questions say "skada", "skick", "kontroll"), which
   * pushed "Vad händer om slutpriset blir lägre?" out of the results (answer test v18)
   */
  async basics(tenantId: string): Promise<FoundFact[]> {
    const found = await this.prisma.chatKnowledge.findMany({
      where: {
        tenantId,
        sourceType: { in: ['business', 'location', 'faq', 'trade_in_faq'] },
      },
      orderBy: [{ sourceType: 'asc' }, { title: 'asc' }, { id: 'asc' }],
      select: { sourceType: true, title: true, body: true },
      take: BASIC_FACTS,
    });
    // Without a business profile (a demo, a shop that has not filled it in), the home page's
    // opening describes the shop: "what do you do?" then needs no lucky search hit
    const home = found.some((fact) => fact.sourceType === 'business')
      ? null
      : await this.homePageOpening(tenantId);
    const facts = home ? [home, ...found] : found;
    let size = 0;
    return facts.filter(
      (fact) =>
        (size += fact.title.length + fact.body.length) <= BASICS_MAX_CHARS,
    );
  }

  /**
   * The first part of the shop's home page (a web page whose address has no path), the
   * first by title when the www. twin is read too; null when none is read
   */
  private async homePageOpening(tenantId: string): Promise<FoundFact | null> {
    const firstParts = await this.prisma.chatKnowledge.findMany({
      where: { tenantId, sourceType: 'web_page', sourceId: { endsWith: ':1' } },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      select: { sourceType: true, title: true, body: true },
      take: MAX_CHAT_WEB_PAGES,
    });
    return firstParts.find((fact) => HOME_PAGE_FACT.test(fact.body)) ?? null;
  }

  /** Whether the shop's knowledge has text from its web pages (the instructions mention them then) */
  async hasPages(tenantId: string): Promise<boolean> {
    const count = await this.prisma.chatKnowledge.count({
      where: { tenantId, sourceType: 'web_page' },
    });
    return count > 0;
  }
}

/**
 * The fact kinds a tool kind covers: a chat-only shop's own services (chat_service) are
 * services to the bot, and its service types' and trade-in pages' FAQ entries
 * (service_type_faq, trade_in_faq) are questions and answers, so its tools and
 * instructions stay the same for every plan. The trade-in FAQ is also trade-in. The
 * shop's web pages are found with kind faq too: its terms (delivery, returns, warranty) are
 * often only on a page, and a search of kind faq would otherwise never see them
 */
export function sourcesOf(kind: ChatKnowledgeSource): ChatKnowledgeSource[] {
  if (kind === 'service') return ['service', 'chat_service'];
  if (kind === 'faq') return [...FAQ_KINDS, 'web_page'];
  if (kind === 'trade_in') return ['trade_in', 'trade_in_faq'];
  return [kind];
}
