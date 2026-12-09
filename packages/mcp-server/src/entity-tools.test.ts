import { describe, expect, it } from 'vitest';
import { at, at$, connect, id, page } from './test-support';

const entity = (n: number, name: string) => ({
  id: id(n),
  name,
  slug: name.toLowerCase().replace(/\s+/g, '-'),
  image: null,
  imageAltText: null,
  position: 0,
  createdAt: at,
  updatedAt: at,
  tenantId: 't1',
  entityTypeId: id(10),
  parentId: id(2),
});

const attribute = (n: number, key: string, name: string) => ({
  id: id(n),
  key,
  name,
  dataType: 'STRING',
  unit: null,
  isFilterable: true,
  isTradeinKey: false,
  tradeInAsked: false,
  position: 0,
  createdAt: at,
  updatedAt: at,
  tenantId: 't1',
});

const value = (n: number, attributeId: string, label: string) => ({
  id: id(n),
  value: label.toLowerCase(),
  label,
  meta: null,
  position: 0,
  createdAt: at,
  updatedAt: at,
  tenantId: 't1',
  attributeId,
});

function changeSet(drafts: Record<string, unknown>[]) {
  return {
    id: id(50),
    title: 'iPhone 17 models',
    summary: 'From apple.com',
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
      action: 'createEntity',
      targetId: 'iphone-17',
      entityId: null,
      payload,
      status: 'pending',
      error: null,
      warnings: ['Creates new values: Color Mist Blue'],
      appliedAt: null,
      createdAt: at,
      changeSetId: id(50),
      tenantId: 't1',
      view: {
        slug: 'iphone-17',
        parentPath: ['Apple', 'iPhone'],
        entityTypeLabel: 'Device',
        attributes: [
          {
            key: 'color',
            name: 'Color',
            values: [
              { label: 'Black', isNew: false },
              { label: 'Mist Blue', isNew: true },
            ],
          },
        ],
      },
    })),
  };
}

describe('entity tools', () => {
  it('list_entity_types_and_attributes: types by id, attributes by key with their labels', async () => {
    const { call } = await connect((c) => {
      if (at$(c, 'GET', '/entity-types')) {
        return {
          json: [
            {
              id: id(10),
              key: 'device',
              label: 'Device',
              description: null,
              position: 0,
              createdAt: at,
              tenantId: 't1',
            },
          ],
        };
      }
      if (at$(c, 'GET', '/entity-attributes')) {
        return {
          json: [
            {
              ...attribute(20, 'color', 'Color'),
              values: [value(30, id(20), 'Black')],
            },
          ],
        };
      }
      return undefined;
    });
    const answer = (await call('list_entity_types_and_attributes')).json();
    expect(answer).toEqual({
      entityTypes: [{ id: id(10), key: 'device', label: 'Device' }],
      attributes: [{ key: 'color', name: 'Color', values: ['Black'] }],
    });
  });

  it('find_devices shows each device’s attribute values, read in one request', async () => {
    const { calls, call } = await connect((c) => {
      if (at$(c, 'GET', '/entities'))
        return { json: page([entity(1, 'iPhone 16')]) };
      if (at$(c, 'GET', '/entity-attribute-values')) {
        return {
          json: [
            {
              id: id(40),
              createdAt: at,
              tenantId: 't1',
              entityId: id(1),
              attributeValueId: id(30),
              attributeValue: {
                ...value(30, id(20), 'Black'),
                attribute: {
                  id: id(20),
                  key: 'color',
                  name: 'Color',
                  unit: null,
                },
              },
            },
          ],
        };
      }
      if (at$(c, 'GET', '/nodes')) return { json: page([]) };
      return undefined;
    });
    const answer = (
      await call('find_devices', { search: 'iPhone 16' })
    ).json() as {
      devices: { attributes: Record<string, string[]> }[];
    };
    expect(answer.devices[0].attributes).toEqual({ color: ['Black'] });
    const valuesCall = calls.find((c) =>
      c.url.pathname.endsWith('/entity-attribute-values'),
    );
    expect(valuesCall?.url.searchParams.get('entityIds')).toBe(id(1));
  });

  it('draft_new_entities sends createEntity drafts and reports names, new values and warnings', async () => {
    const { calls, call } = await connect((c) => {
      if (!at$(c, 'POST', '/entity-drafts')) return undefined;
      const body = c.body as { drafts: Record<string, unknown>[] };
      return { status: 201, json: changeSet(body.drafts) };
    });
    const result = await call('draft_new_entities', {
      title: 'iPhone 17 models',
      summary: 'From apple.com',
      entities: [
        {
          entity: { name: 'iPhone 17', parentId: id(2), entityTypeId: id(10) },
          attributes: { color: ['Black', 'Mist Blue'] },
        },
      ],
    });
    expect(result.isError).toBe(false);
    const body = calls[0].body as { drafts: Record<string, unknown>[] };
    expect(body.drafts).toEqual([
      {
        action: 'createEntity',
        entity: { name: 'iPhone 17', parentId: id(2), entityTypeId: id(10) },
        attributes: { color: ['Black', 'Mist Blue'] },
      },
    ]);
    expect(result.json().drafts).toEqual([
      expect.objectContaining({
        name: 'iPhone 17',
        parentPath: ['Apple', 'iPhone'],
        attributes: { color: ['Black', 'Mist Blue (new)'] },
        warnings: ['Creates new values: Color Mist Blue'],
        entityId: null,
      }),
    ]);
  });

  it('needs a title and summary on the first call', async () => {
    const { calls, call } = await connect(() => undefined);
    const result = await call('draft_new_entities', {
      entities: [{ entity: { name: 'iPhone 17' } }],
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('title and a summary');
    expect(calls).toHaveLength(0);
  });
});
