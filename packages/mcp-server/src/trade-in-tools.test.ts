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
      action: 'setTradeInPrices',
      targetId: id(1),
      before: [{ attributeValueId: GB128, price: 3000 }],
      payload,
      status: 'pending',
      error: null,
      warnings: [],
      appliedAt: null,
      createdAt: at,
      changeSetId: id(50),
      tenantId: 't1',
      view: {
        entityName: 'iPhone 13',
        parentPath: ['Apple', 'iPhone'],
        attributeName: 'Storage',
        rows: [{ size: '128 GB', before: 3000, after: 2700 }],
        changedSince: false,
      },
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
});
