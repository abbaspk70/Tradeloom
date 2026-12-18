import { describe, expect, it } from 'vitest';
import { at, at$, connect, id, page } from './test-support';

const GB128 = id(30);
const GB256 = id(31);

const storage = {
  id: id(20),
  key: 'storage',
  name: 'Storage',
  dataType: 'STRING',
  unit: null,
  isFilterable: true,
  isTradeinKey: true,
  tradeInAsked: false,
  singleValue: false,
  position: 0,
  createdAt: at,
  updatedAt: at,
  tenantId: 't1',
  values: [
    { label: '128 GB', value: '128-gb', id: GB128 },
    { label: '256 GB', value: '256-gb', id: GB256 },
  ].map((value) => ({
    ...value,
    meta: null,
    position: 0,
    createdAt: at,
    updatedAt: at,
    tenantId: 't1',
    attributeId: id(20),
  })),
};

const textView = (payload: Record<string, unknown>) =>
  payload.action === 'setTradeInPrices'
    ? {
        entityName: 'iPhone 13',
        parentPath: ['Apple', 'iPhone'],
        attributeName: 'Storage',
        rows: [{ size: '128 GB', before: 3000, after: 2700 }],
        texts: [],
        faq: null,
      }
    : payload.action === 'setTradeInPageText'
      ? {
          entityName: 'iPhone 13',
          parentPath: ['Apple', 'iPhone'],
          attributeName: null,
          rows: [],
          texts: [{ field: 'seoTitle', before: null, after: payload.seoTitle }],
          faq: null,
        }
      : {
          entityName: 'All trade-in pages',
          parentPath: [],
          attributeName: null,
          rows: [],
          texts: [],
          faq: { before: [], after: payload.faq },
        };

const beforeOf = (payload: Record<string, unknown>) =>
  payload.action === 'setTradeInPrices'
    ? [{ attributeValueId: GB128, price: 3000 }]
    : payload.action === 'setTradeInPageText'
      ? { description: null, seoTitle: null, seoDescription: null }
      : {
          descriptionTemplate: null,
          seoTitleTemplate: null,
          seoDescriptionTemplate: null,
          faq: [],
        };

function changeSet(drafts: Record<string, unknown>[]) {
  return {
    id: id(50),
    title: 'iPhone 13 −10%',
    summary: 'As asked',
    status: 'pending',
    createdByUserId: 'u1',
    createdByApiTokenId: 'k1',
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
      targetId: id(1),
      before: beforeOf(payload),
      payload,
      status: 'pending',
      error: null,
      warnings: [],
      appliedAt: null,
      createdAt: at,
      changeSetId: id(50),
      tenantId: 't1',
      view: { ...textView(payload), changedSince: false },
    })),
  };
}

describe('trade-in tools', () => {
  it('get_trade_in_prices groups the prices by device, sizes by label', async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'GET', '/trade-in/prices')
        ? {
            json: page([
              {
                id: id(70),
                entity: { id: id(1), name: 'iPhone 13', slug: 'iphone-13' },
                attributeValue: { id: GB128, value: '128-gb', label: '128 GB' },
                price: 3000,
              },
              {
                id: id(71),
                entity: { id: id(1), name: 'iPhone 13', slug: 'iphone-13' },
                attributeValue: { id: GB256, value: '256-gb', label: '256 GB' },
                price: 3500,
              },
            ]),
          }
        : undefined,
    );
    const answer = (
      await call('get_trade_in_prices', { entityId: id(1) })
    ).json() as {
      devices: unknown[];
    };
    expect(answer.devices).toEqual([
      {
        entityId: id(1),
        name: 'iPhone 13',
        prices: [
          { size: '128 GB', price: 3000 },
          { size: '256 GB', price: 3500 },
        ],
      },
    ]);
    expect(calls[0].url.searchParams.get('entityId')).toBe(id(1));
  });

  it('draft_trade_in_prices sends size ids for the labels and reports old → new', async () => {
    const { calls, call } = await connect((c) => {
      if (at$(c, 'GET', '/entity-attributes')) return { json: [storage] };
      if (!at$(c, 'POST', '/trade-in-drafts')) return undefined;
      return {
        status: 201,
        json: changeSet(
          (c.body as { drafts: Record<string, unknown>[] }).drafts,
        ),
      };
    });
    const result = await call('draft_trade_in_prices', {
      title: 'iPhone 13 −10%',
      summary: 'As asked',
      devices: [{ entityId: id(1), prices: [{ size: '128 gb', price: 2700 }] }],
    });
    expect(result.isError).toBe(false);
    const post = calls.find((c) => c.method === 'POST')!;
    expect((post.body as { drafts: unknown[] }).drafts).toEqual([
      {
        action: 'setTradeInPrices',
        entityId: id(1),
        prices: [{ attributeValueId: GB128, price: 2700 }],
      },
    ]);
    expect((result.json() as { drafts: unknown[] }).drafts[0]).toMatchObject({
      device: 'iPhone 13',
      prices: [{ size: '128 GB', before: 3000, after: 2700 }],
    });
  });

  it('refuses a size the trade-in attribute does not have, sending nothing', async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'GET', '/entity-attributes') ? { json: [storage] } : undefined,
    );
    const result = await call('draft_trade_in_prices', {
      title: 'x',
      summary: 'y',
      devices: [{ entityId: id(1), prices: [{ size: '1 TB', price: 5000 }] }],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('"1 TB" is not a value of Storage');
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('get_trade_in_page_templates and get_trade_in_page read the texts', async () => {
    const templates = {
      descriptionTemplate: '<p>Sälj din {entity_name}</p>',
      seoTitleTemplate: 'Sälj {entity_name}',
      seoDescriptionTemplate: null,
      faq: [{ question: 'Hur får jag betalt?', answer: 'Till kontot.' }],
    };
    const devicePage = {
      own: { description: null, seoTitle: null, seoDescription: null },
      page: {
        description: '<p>Sälj din iPhone 13</p>',
        seoTitle: 'Sälj iPhone 13',
        seoDescription: null,
        faq: templates.faq,
      },
    };
    const { call } = await connect((c) =>
      at$(c, 'GET', '/trade-in/page-templates')
        ? { json: templates }
        : at$(c, 'GET', `/trade-in/pages/${id(1)}`)
          ? { json: devicePage }
          : undefined,
    );
    expect((await call('get_trade_in_page_templates', {})).json()).toEqual(
      templates,
    );
    expect(
      (await call('get_trade_in_page', { entityId: id(1) })).json(),
    ).toEqual(devicePage);
  });

  it('draft_trade_in_page_texts sends one text draft per device and reports old → new', async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'POST', '/trade-in-drafts')
        ? {
            status: 201,
            json: changeSet(
              (c.body as { drafts: Record<string, unknown>[] }).drafts,
            ),
          }
        : undefined,
    );
    const result = await call('draft_trade_in_page_texts', {
      title: 'iPhone 13 text',
      summary: 'As asked',
      devices: [{ entityId: id(1), seoTitle: 'Sälj din {entity_name} idag' }],
    });
    expect(result.isError).toBe(false);
    expect((calls[0].body as { drafts: unknown[] }).drafts).toEqual([
      {
        action: 'setTradeInPageText',
        entityId: id(1),
        seoTitle: 'Sälj din {entity_name} idag',
      },
    ]);
    expect((result.json() as { drafts: unknown[] }).drafts[0]).toMatchObject({
      kind: 'page texts',
      device: 'iPhone 13',
      texts: [
        {
          field: 'seoTitle',
          before: null,
          after: 'Sälj din {entity_name} idag',
        },
      ],
    });
  });

  it('draft_trade_in_page_templates sends the fields given, and refuses none', async () => {
    const faq = [{ question: 'Hur får jag betalt?', answer: 'Inom 2 dagar.' }];
    const { calls, call } = await connect((c) =>
      at$(c, 'POST', '/trade-in-drafts')
        ? {
            status: 201,
            json: changeSet(
              (c.body as { drafts: Record<string, unknown>[] }).drafts,
            ),
          }
        : undefined,
    );
    const empty = await call('draft_trade_in_page_templates', {
      title: 'FAQ',
      summary: 'x',
    });
    expect(empty.isError).toBe(true);
    expect(calls).toHaveLength(0);

    const result = await call('draft_trade_in_page_templates', {
      title: 'FAQ',
      summary: 'Payment answer',
      faq,
    });
    expect(result.isError).toBe(false);
    expect(calls[0].body).toEqual({
      title: 'FAQ',
      summary: 'Payment answer',
      drafts: [{ action: 'setTradeInPageTemplates', faq }],
    });
    expect((result.json() as { drafts: unknown[] }).drafts[0]).toMatchObject({
      kind: 'templates',
      faq: { after: faq },
    });
  });
});
