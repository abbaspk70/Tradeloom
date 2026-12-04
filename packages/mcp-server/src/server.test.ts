import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { TradeloomApi } from './api';
import { createServer } from './server';

const API = 'http://gateway.test/api';
const TOKEN = 'tl_pat_test-token';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = '2026-12-01T10:00:00.000Z';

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
const page = (data: unknown[]) => ({
  data,
  meta: { total: data.length, page: 1, limit: 50, totalPages: 1 },
});

interface Call {
  method: string;
  url: URL;
  body: unknown;
  authorization: string | null;
}
type Route = (
  call: Call,
) =>
  | { status?: number; json: unknown; headers?: Record<string, string> }
  | undefined;

async function connect(route: Route) {
  const calls: Call[] = [];
  const fakeFetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? 'GET',
      url: new URL(String(input)),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      authorization: headers.get('authorization'),
    };
    calls.push(call);
    const answer = route(call) ?? {
      status: 404,
      json: { message: `no route ${call.url.pathname}` },
    };
    return new Response(JSON.stringify(answer.json), {
      status: answer.status ?? 200,
      headers: { 'content-type': 'application/json', ...answer.headers },
    });
  }) as typeof fetch;
  const server = createServer(
    new TradeloomApi({ apiUrl: API, token: TOKEN }, fakeFetch),
  );
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(clientSide);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = (await client.callTool({
      name,
      arguments: args,
    })) as CallToolResult;
    const text = result.content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('');
    return {
      isError: result.isError === true,
      text,
      json: () => JSON.parse(text) as Record<string, unknown>,
    };
  };
  return { client, calls, call };
}

const at$ = (call: Call, method: string, path: string) =>
  call.method === method && call.url.pathname === `/api${path}`;

describe('tradeloom MCP server', () => {
  it('lists the read and draft tools, read tools marked read-only, with the instructions', async () => {
    const { client } = await connect(() => undefined);
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    expect([...byName.keys()].sort()).toEqual([
      'draft_collection_rule',
      'draft_page_updates',
      'draft_pages',
      'draft_reorder',
      'find_devices',
      'find_pages',
      'get_change_set',
      'get_guidelines',
      'get_page',
      'list_page_groups_and_types',
      'page_tree',
      'preview_menu',
      'store_product_count',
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

  it('store_product_count needs a tag or a product type', async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'GET', '/integrations/shopify/product-count')
        ? {
            json: {
              count: 3,
              precision: 'EXACT',
              query: 'status:active tag:"x"',
            },
          }
        : undefined,
    );
    expect((await call('store_product_count', {})).isError).toBe(true);
    const result = (
      await call('store_product_count', {
        tag: 'iPhone 15 Reservdelar',
        productType: 'Skärm',
      })
    ).json();
    expect(result.count).toBe(3);
    expect(Object.fromEntries(calls[0].url.searchParams)).toEqual({
      tag: 'iPhone 15 Reservdelar',
      productType: 'Skärm',
    });
  });
});
