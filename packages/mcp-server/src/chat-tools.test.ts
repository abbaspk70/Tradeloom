import { describe, expect, it } from 'vitest';
import type { TenantFeature } from '@tradeloom/contracts';
import { at, at$, connect, id } from './test-support';

const DROP_IN = id(1);
const SCREEN = id(10);
const SET = id(50);

/** The gateway's answer to POST /chat-drafts: the drafts it was sent, as a pending set */
const setOf = (drafts: Record<string, unknown>[]) => ({
  id: SET,
  title: 'Frakt',
  summary: 'Fri frakt från 499 kr.',
  status: 'pending',
  createdByUserId: 'u1',
  createdByApiTokenId: 'tok1',
  decidedByUserId: null,
  decidedAt: null,
  error: null,
  createdAt: at,
  updatedAt: at,
  tenantId: 't1',
  drafts: drafts.map((payload, position) => ({
    id: id(60 + position),
    position,
    action: payload.action,
    targetId: 'x',
    before: null,
    payload,
    status: 'pending',
    error: null,
    warnings: [],
    appliedAt: null,
    createdAt: at,
    changeSetId: SET,
    tenantId: 't1',
    view: {
      kind: String(payload.action).endsWith('Question')
        ? 'question'
        : String(payload.action).endsWith('Service')
          ? 'service'
          : 'webPage',
      name: 'x',
      fields: [],
      changedSince: false,
    },
  })),
});

const names = async (features: TenantFeature[], scopes?: string[]) => {
  const { client } = await connect(() => undefined, { features, scopes });
  const { tools } = await client.listTools();
  return tools.map((tool) => tool.name).sort();
};

describe('the plan decides the tools', () => {
  it('gives a full shop the chat questions but not the chat-only services', async () => {
    const tools = await names(['catalog', 'store_sync', 'trade_in', 'chat']);
    expect(tools).toContain('draft_chat_questions');
    expect(tools).toContain('draft_pages');
    expect(tools).not.toContain('list_chat_services');
    expect(tools).not.toContain('draft_chat_services');
  });

  it('gives a catalog shop without chat, store or trade-in none of those tools', async () => {
    const tools = await names(['catalog']);
    expect(tools).toContain('find_pages');
    expect(
      tools.filter((name) => /chat|trade_in|store|menu/.test(name)),
    ).toEqual([]);
  });

  it('drafts only with the scope', async () => {
    const tools = await names(['chat'], ['content:read']);
    expect(tools).toEqual([
      'chat_unanswered_questions',
      'get_chat_change_set',
      'get_guidelines',
      'list_chat_questions',
      'list_chat_services',
      'list_chat_web_pages',
    ]);
  });

  it('reads a page without its store state when the plan has no store sync', async () => {
    const page = {
      id: id(5),
      name: 'Om oss',
      slug: 'om-oss',
      position: 0,
      isActive: true,
      isMenuItem: false,
      isPrimary: false,
      title: null,
      shortDescription: null,
      descriptionHtml: null,
      seoTitle: null,
      seoDescription: null,
      imageAltText: null,
      image: null,
      createdAt: at,
      updatedAt: at,
      tenantId: 't1',
      entityId: null,
      nodeGroupId: null,
      nodeTypeId: null,
      parentId: null,
    };
    const { call, calls } = await connect(
      (c) => {
        if (at$(c, 'GET', `/nodes/${id(5)}`)) return { json: page };
        if (at$(c, 'GET', '/nodes'))
          return {
            json: {
              data: [],
              meta: { total: 0, page: 1, limit: 100, totalPages: 0 },
            },
          };
        return undefined;
      },
      { features: ['catalog'] },
    );
    const result = await call('get_page', { id: id(5) });
    expect(result.isError).toBe(false);
    expect(calls.some((c) => c.url.pathname.includes('sync-resources'))).toBe(
      false,
    );
  });
});

describe('chat tools', () => {
  it('drafts new, changed and removed questions in one set', async () => {
    const { call, calls } = await connect(
      (c) =>
        at$(c, 'POST', '/chat-drafts')
          ? {
              json: setOf(
                (c.body as { drafts: Record<string, unknown>[] }).drafts,
              ),
            }
          : undefined,
      { features: ['chat'] },
    );
    const result = await call('draft_chat_questions', {
      title: 'Frakt',
      summary: 'Fri frakt från 499 kr.',
      questions: [
        {
          question: 'Vad kostar frakten?',
          answer: 'Frakten är gratis när du handlar för minst 499 kr.',
        },
        {
          questionId: DROP_IN,
          question: 'Behöver jag boka tid?',
          answer: 'Nej, vi har drop-in.',
        },
      ],
      remove: [id(2)],
    });
    expect(result.isError).toBe(false);
    expect(calls[0].body).toEqual({
      title: 'Frakt',
      summary: 'Fri frakt från 499 kr.',
      drafts: [
        {
          action: 'createQuestion',
          question: 'Vad kostar frakten?',
          answer: 'Frakten är gratis när du handlar för minst 499 kr.',
        },
        {
          action: 'updateQuestion',
          questionId: DROP_IN,
          question: 'Behöver jag boka tid?',
          answer: 'Nej, vi har drop-in.',
        },
        { action: 'deleteQuestion', questionId: id(2) },
      ],
    });
    expect(result.json()).toMatchObject({ changeSetId: SET, draftsInSet: 3 });
  });

  it('drafts a service whole and needs a title for a new set', async () => {
    const { call, calls } = await connect(
      (c) =>
        at$(c, 'POST', '/chat-drafts')
          ? {
              json: setOf(
                (c.body as { drafts: Record<string, unknown>[] }).drafts,
              ),
            }
          : undefined,
      { features: ['chat'] },
    );
    const missing = await call('draft_chat_services', {
      services: [{ name: 'Skärmbyte', price: 1500 }],
    });
    expect(missing.isError).toBe(true);
    expect(calls).toHaveLength(0);
    await call('draft_chat_services', {
      changeSetId: SET,
      services: [{ serviceId: SCREEN, name: 'Skärmbyte', price: 1400 }],
    });
    expect(calls[0].body).toEqual({
      changeSetId: SET,
      drafts: [
        {
          action: 'updateService',
          serviceId: SCREEN,
          service: { name: 'Skärmbyte', price: 1400 },
        },
      ],
    });
  });

  it('drafts web pages to add, tick, untick and remove', async () => {
    const { call, calls } = await connect(
      (c) =>
        at$(c, 'POST', '/chat-drafts')
          ? {
              json: setOf(
                (c.body as { drafts: Record<string, unknown>[] }).drafts,
              ),
            }
          : undefined,
      { features: ['chat', 'catalog'] },
    );
    const result = await call('draft_chat_web_pages', {
      changeSetId: SET,
      add: ['https://shop.example/policies/refund-policy'],
      tick: [id(20)],
      untick: [id(21)],
      remove: [id(22)],
    });
    expect(result.isError).toBe(false);
    expect(calls[0].body).toEqual({
      changeSetId: SET,
      drafts: [
        {
          action: 'addWebPage',
          url: 'https://shop.example/policies/refund-policy',
        },
        { action: 'updateWebPage', pageId: id(20), included: true },
        { action: 'updateWebPage', pageId: id(21), included: false },
        { action: 'deleteWebPage', pageId: id(22) },
      ],
    });
  });

  it('refuses a page address that is not https', async () => {
    const { call, calls } = await connect(() => undefined, {
      features: ['chat'],
    });
    const result = await call('draft_chat_web_pages', {
      changeSetId: SET,
      add: ['http://shop.example/terms'],
    });
    expect(result.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('shows unanswered questions as groups of examples', async () => {
    const { call } = await connect(
      (c) =>
        at$(c, 'GET', '/chat/unanswered')
          ? {
              json: {
                questions: 3,
                groups: [
                  {
                    count: 2,
                    lastAskedAt: at,
                    questions: [
                      {
                        text: 'Vad kostar frakt?',
                        askedAt: at,
                        conversationId: 'c1',
                      },
                      {
                        text: 'Frakt kostnad?',
                        askedAt: at,
                        conversationId: 'c2',
                      },
                    ],
                  },
                ],
              },
            }
          : undefined,
      { features: ['chat'] },
    );
    expect((await call('chat_unanswered_questions')).json()).toEqual({
      questionsRead: 3,
      groups: [
        {
          count: 2,
          lastAskedAt: at,
          examples: ['Vad kostar frakt?', 'Frakt kostnad?'],
        },
      ],
    });
  });
});
