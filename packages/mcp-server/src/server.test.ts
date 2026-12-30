import { describe, expect, it } from 'vitest';
import { at, at$, connect, id, page, TOKEN } from './test-support';

function node(
  n: number,
  name: string,
  parentId: string | null,
  extra: Record<string, unknown> = {},
) {
  return {
    id: id(n),
    name,
    slug: name.toLowerCase().replace(/ /g, '-'),
    position: 0,
    isActive: true,
    isMenuItem: false,
    isPrimary: false,
    title: null,
    shortDescription: null,
    descriptionHtml: '<p>Long text</p>',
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
    parentId,
    ...extra,
  };
}
describe('tradeloom MCP server', () => {
  it('lists the read and draft tools, read tools marked read-only, with the instructions', async () => {
    const { client } = await connect(() => undefined);
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    expect([...byName.keys()].sort()).toEqual([
      'chat_unanswered_questions',
      'draft_chat_questions',
      'draft_chat_web_pages',
      'draft_collection_rules',
      'draft_entity_updates',
      'draft_new_entities',
      'draft_new_services',
      'draft_page_updates',
      'draft_pages',
      'draft_reorder',
      'draft_service_option_update',
      'draft_service_type_update',
      'draft_service_updates',
      'draft_trade_in_page_templates',
      'draft_trade_in_page_texts',
      'draft_trade_in_prices',
      'find_devices',
      'find_pages',
      'find_services',
      'get_change_set',
      'get_chat_change_set',
      'get_entity_change_set',
      'get_guidelines',
      'get_page',
      'get_service',
      'get_service_change_set',
      'get_trade_in_change_set',
      'get_trade_in_page',
      'get_trade_in_page_templates',
      'get_trade_in_prices',
      'list_chat_questions',
      'list_chat_web_pages',
      'list_entity_types_and_attributes',
      'list_page_groups_and_types',
      'list_service_types',
      'page_tree',
      'preview_menu',
      'store_product_counts',
    ]);
    for (const tool of tools) {
      expect(tool.description).toBeTruthy();
      expect(tool.annotations?.readOnlyHint).toBe(
        !tool.name.startsWith('draft_'),
      );
    }
    // The contract schemas reach the client as JSON schema
    const findPages = byName.get('find_pages')!.inputSchema as {
      properties: Record<string, { type?: string }>;
    };
    expect(Object.keys(findPages.properties)).toEqual(
      expect.arrayContaining([
        'search',
        'parentId',
        'nodeGroupId',
        'sort',
        'page',
        'limit',
      ]),
    );
    const draftPages = byName.get('draft_pages')!.inputSchema as {
      properties: Record<string, unknown>;
    };
    expect(Object.keys(draftPages.properties).sort()).toEqual([
      'changeSetId',
      'pages',
      'summary',
      'title',
    ]);
    expect(client.getInstructions()).toContain('get_guidelines first');
  });

  it('sends the token, reads the guidelines as text with the limits', async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'GET', '/business-profile/content-guidelines')
        ? {
            json: {
              text: '# Rules\nNewest first.',
              seoTitleMax: 70,
              seoDescriptionMax: 160,
              updatedAt: at,
            },
          }
        : undefined,
    );
    const result = await call('get_guidelines');
    expect(result.isError).toBe(false);
    expect(result.text).toContain('Newest first.');
    expect(result.text).toContain('SEO title: at most 70 characters');
    expect(calls[0].authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('find_pages passes the filters and returns summaries without texts', async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'GET', '/nodes')
        ? { json: page([node(1, 'Skärm', null)]) }
        : undefined,
    );
    const result = (
      await call('find_pages', { parentId: 'root', sort: 'position', limit: 5 })
    ).json();
    expect(Object.fromEntries(calls[0].url.searchParams)).toMatchObject({
      parentId: 'root',
      sort: 'position',
      limit: '5',
      page: '1',
    });
    expect(result.total).toBe(1);
    expect((result.pages as Record<string, unknown>[])[0]).not.toHaveProperty(
      'descriptionHtml',
    );
  });

  it('get_page adds the parent path, children in order and the store state', async () => {
    const { calls, call } = await connect((c) => {
      if (at$(c, 'GET', `/nodes/${id(3)}`))
        return { json: node(3, 'iPhone 15', id(2)) };
      if (at$(c, 'GET', `/nodes/${id(2)}`))
        return { json: node(2, 'Apple', id(1)) };
      if (at$(c, 'GET', `/nodes/${id(1)}`))
        return { json: node(1, 'Skärm', null) };
      if (at$(c, 'GET', '/nodes'))
        return { json: page([node(4, 'Pro', id(3))]) };
      if (at$(c, 'GET', '/integrations/sync-resources')) {
        return {
          json: page([
            {
              id: 'r1',
              provider: 'shopify',
              resourceType: 'node',
              resourceId: id(3),
              targetType: 'collection',
              externalId: 'gid://shopify/Collection/1',
              externalHandle: 'iphone-15',
              syncStatus: 'synced',
              syncHash: null,
              lastSyncedAt: at,
              errorMessage: null,
              creationSyncedAt: at,
              relationshipsSyncedAt: null,
              syncStage: null,
              relationshipErrors: null,
              resourceName: 'iPhone 15',
              createdAt: at,
              updatedAt: at,
              tenantId: 't1',
            },
          ]),
        };
      }
      return undefined;
    });
    const result = (await call('get_page', { id: id(3) })).json();
    expect(result.parentPath).toEqual([
      { id: id(1), name: 'Skärm' },
      { id: id(2), name: 'Apple' },
    ]);
    expect(result.children).toMatchObject({
      total: 1,
      pages: [{ name: 'Pro' }],
    });
    expect(result.store).toEqual([
      expect.objectContaining({
        targetType: 'collection',
        handle: 'iphone-15',
      }),
    ]);
    const childrenCall = calls.find((c) => at$(c, 'GET', '/nodes'))!;
    expect(childrenCall.url.searchParams.get('parentId')).toBe(id(3));
    expect(childrenCall.url.searchParams.get('sort')).toBe('position');
  });

  it('page_tree shows the levels asked for and counts the rest', async () => {
    const tree = [
      {
        ...node(1, 'Skärm', null, { isMenuItem: true }),
        children: [
          {
            ...node(2, 'Apple', id(1)),
            children: [{ ...node(3, 'iPhone 15', id(2)), children: [] }],
          },
        ],
      },
    ];
    const pick = ({
      id: i,
      name,
      slug,
      parentId,
      position,
      isActive,
      isMenuItem,
      isPrimary,
      image,
      imageAltText,
      entityId,
      nodeGroupId,
      nodeTypeId,
      children,
    }: Record<string, unknown>) => ({
      id: i,
      name,
      slug,
      parentId,
      position,
      isActive,
      isMenuItem,
      isPrimary,
      image,
      imageAltText,
      entityId,
      nodeGroupId,
      nodeTypeId,
      children,
    });
    const strip = (items: Record<string, unknown>[]): unknown[] =>
      items.map((item) => ({
        ...pick(item),
        children: strip(item.children as Record<string, unknown>[]),
      }));
    const { call } = await connect((c) =>
      at$(c, 'GET', '/nodes/tree') ? { json: strip(tree) } : undefined,
    );
    const result = await call('page_tree', { depth: 2 });
    expect(result.text).toBe(
      [
        `- Skärm [${id(1)}] (menu)`,
        `  - Apple [${id(2)}] — 1 children not shown`,
      ].join('\n'),
    );
  });

  it('draft_pages starts a set with the actions filled in and reports the added drafts', async () => {
    const { calls, call } = await connect((c) => {
      if (!at$(c, 'POST', '/content-drafts')) return undefined;
      const body = c.body as { drafts: Record<string, unknown>[] };
      return {
        status: 201,
        json: {
          id: id(50),
          title: 'Samsung',
          summary: 'Adds Samsung',
          status: 'pending',
          createdByUserId: 'u1',
          createdByApiTokenId: 'k1',
          guidelinesUpdatedAt: at,
          decidedByUserId: null,
          decidedAt: null,
          error: null,
          createdAt: at,
          updatedAt: at,
          tenantId: 't1',
          drafts: body.drafts.map((payload, position) => ({
            id: id(60 + position),
            position,
            key: (payload.key as string | undefined) ?? null,
            action: payload.action,
            nodeId: null,
            payload,
            baseUpdatedAt: null,
            status: 'pending',
            error: null,
            warnings:
              position === 1
                ? ['SEO title is 80 characters (guideline: 70)']
                : [],
            appliedAt: null,
            createdAt: at,
            changeSetId: id(50),
            tenantId: 't1',
            view: {
              pageName: null,
              parentPath: ['Skärm'],
              current: {},
              before: [],
              after: [],
              names: {},
            },
          })),
        },
      };
    });
    const result = await call('draft_pages', {
      title: 'Samsung',
      summary: 'Adds Samsung',
      pages: [
        { key: 'samsung', node: { name: 'Samsung', parentId: id(1) } },
        {
          node: {
            name: 'Galaxy S24',
            parentId: 'draft:samsung',
            seoTitle: 'x'.repeat(80),
          },
        },
      ],
    });
    expect(result.isError).toBe(false);
    const body = calls[0].body as {
      title: string;
      drafts: { action: string }[];
    };
    expect(body.title).toBe('Samsung');
    expect(body.drafts.map((draft) => draft.action)).toEqual([
      'createNode',
      'createNode',
    ]);
    const answer = result.json();
    expect(answer.changeSetId).toBe(id(50));
    expect(answer.added).toEqual([
      expect.objectContaining({
        key: 'samsung',
        page: 'Samsung',
        warnings: [],
      }),
      expect.objectContaining({
        page: 'Galaxy S24',
        warnings: ['SEO title is 80 characters (guideline: 70)'],
      }),
    ]);
  });

  it("draft_collection_rules sends every page's rule in one call", async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'POST', '/content-drafts')
        ? { status: 400, json: { message: ['stop here'] } }
        : undefined,
    );
    const rule = (model: string) => ({
      nodeId: `draft:${model.replace(' ', '-')}`,
      matchPolicy: 'all',
      rules: [
        {
          column: 'tag',
          relation: 'equals',
          condition: `${model} Reservdelar`,
        },
        { column: 'product_type', relation: 'equals', condition: 'Skärm' },
      ],
    });
    await call('draft_collection_rules', {
      changeSetId: id(50),
      collections: [rule('Galaxy S24'), rule('Galaxy S25')],
    });
    expect(calls).toHaveLength(1);
    const body = calls[0].body as { drafts: Record<string, unknown>[] };
    expect(body.drafts).toEqual([
      {
        action: 'setCollectionRule',
        provider: 'shopify',
        ...rule('Galaxy S24'),
      },
      {
        action: 'setCollectionRule',
        provider: 'shopify',
        ...rule('Galaxy S25'),
      },
    ]);
  });

  it('refuses a first draft call without title and summary, before calling the API', async () => {
    const { calls, call } = await connect(() => undefined);
    const result = await call('draft_reorder', {
      parentId: null,
      nodeIds: [id(1)],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('needs a title and a summary');
    expect(calls).toHaveLength(0);
  });

  it('refuses invalid input at the tool, e.g. an image on a new page', async () => {
    const { calls, call } = await connect(() => undefined);
    const result = await call('draft_pages', {
      title: 't',
      summary: 's',
      pages: [
        {
          node: {
            name: 'X',
            parentId: null,
            image: 'https://example.com/x.png',
          },
        },
      ],
    });
    expect(result.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('returns API errors as readable tool errors: 400 lists the problems, 500 the ref', async () => {
    const { call } = await connect((c) =>
      at$(c, 'POST', '/content-drafts')
        ? {
            status: 400,
            json: {
              message: [
                'draft 1 (createNode): parent x not found',
                'slug "a" is taken',
              ],
            },
          }
        : {
            status: 500,
            json: { message: 'Internal server error' },
            headers: { 'x-correlation-id': 'cid-1' },
          },
    );
    const draft = await call('draft_page_updates', {
      changeSetId: id(50),
      updates: [{ nodeId: id(3), changes: { title: 'New' } }],
    });
    expect(draft).toMatchObject({
      isError: true,
      text: '400: draft 1 (createNode): parent x not found; slug "a" is taken',
    });
    const guidelines = await call('get_guidelines');
    expect(guidelines).toMatchObject({
      isError: true,
      text: '500: Internal server error (ref cid-1)',
    });
  });

  it('refuses an answer in an unexpected shape instead of passing it on', async () => {
    const { call } = await connect((c) =>
      at$(c, 'GET', '/business-profile/content-guidelines')
        ? { json: { text: 1 } }
        : undefined,
    );
    const result = await call('get_guidelines');
    expect(result.isError).toBe(true);
    expect(result.text).toContain('unexpected shape');
  });

  it('store_product_counts checks many pages in one call, a failed check keeps the others', async () => {
    const { calls, call } = await connect((c) => {
      if (!at$(c, 'GET', '/integrations/shopify/product-count'))
        return undefined;
      if (c.url.searchParams.get('tag') === 'Broken')
        return { status: 502, json: { message: 'Shopify is down' } };
      return {
        json: {
          count: Number(c.url.searchParams.get('tag')?.slice(-1) ?? 0),
          precision: 'EXACT',
          query: 'status:active',
        },
      };
    });
    expect((await call('store_product_counts', { checks: [{}] })).isError).toBe(
      true,
    );
    expect(calls).toHaveLength(0);
    const checks = [1, 2, 3, 4, 5, 6].map((n) => ({
      tag: `Galaxy S2${n}`,
      productType: 'Skärm',
    }));
    const result = (
      await call('store_product_counts', {
        checks: [...checks, { tag: 'Broken' }],
      })
    ).json() as { counts: Record<string, unknown>[] };
    expect(result.counts.map((row) => row.count)).toEqual([
      1,
      2,
      3,
      4,
      5,
      6,
      undefined,
    ]);
    expect(result.counts[0]).toEqual({
      tag: 'Galaxy S21',
      productType: 'Skärm',
      count: 1,
      precision: 'EXACT',
    });
    expect(result.counts[6].error).toContain('Shopify is down');
    expect(Object.fromEntries(calls[0].url.searchParams)).toEqual({
      tag: 'Galaxy S21',
      productType: 'Skärm',
    });
  });

  it('find_pages says how to narrow a search with more than one page of results', async () => {
    const { call } = await connect((c) =>
      at$(c, 'GET', '/nodes')
        ? {
            json: {
              data: [node(1, 'Skärmskydd', null)],
              meta: { total: 398, page: 1, limit: 50, totalPages: 8 },
            },
          }
        : undefined,
    );
    const result = (await call('find_pages', { search: 'Skärm' })).json();
    expect(result.more).toContain('398 pages match');
    expect(result.more).toContain('nodeTypeId');
  });
});
