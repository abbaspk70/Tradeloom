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
  singleValue: false,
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
      action: payload.action,
      targetId: 'iphone-17',
      entityId: null,
      payload,
      baseUpdatedAt: payload.action === 'updateEntity' ? at : null,
      status: 'pending',
      error: null,
      warnings: ['Creates new values: Color Mist Blue'],
      appliedAt: null,
      createdAt: at,
      changeSetId: id(50),
      tenantId: 't1',
      view: {
        name: 'iPhone 17',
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
        current:
          payload.action === 'updateEntity'
            ? {
                image: 'https://res.cloudinary.com/x/old.png',
                imageAltText: null,
                attributes: [{ key: 'color', name: 'Color', labels: [] }],
              }
            : null,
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
            {
              ...attribute(21, 'device_category', 'Enhetstyp'),
              singleValue: true,
              values: [value(31, id(21), 'Smartphone')],
            },
          ],
        };
      }
      return undefined;
    });
    const answer = (await call('list_entity_types_and_attributes')).json();
    expect(answer).toEqual({
      entityTypes: [{ id: id(10), key: 'device', label: 'Device' }],
      attributes: [
        { key: 'color', name: 'Color', singleValue: false, values: ['Black'] },
        {
          key: 'device_category',
          name: 'Enhetstyp',
          singleValue: true,
          values: ['Smartphone'],
        },
      ],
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
    expect(answer.devices[0]).toMatchObject({
      image: null,
      imageAltText: null,
    });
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

  it('draft_entity_updates sends updateEntity drafts with the image now and the change', async () => {
    const { calls, call } = await connect((c) => {
      if (!at$(c, 'POST', '/entity-drafts')) return undefined;
      const body = c.body as { drafts: Record<string, unknown>[] };
      return { status: 201, json: changeSet(body.drafts) };
    });
    const result = await call('draft_entity_updates', {
      changeSetId: id(50),
      updates: [
        {
          entityId: id(1),
          changes: {
            image: 'https://www.apple.com/iphone-17.jpg',
            imageAltText: 'iPhone 17 i Mist Blue',
          },
        },
      ],
    });
    expect(result.isError).toBe(false);
    const body = calls[0].body as { drafts: Record<string, unknown>[] };
    expect(body.drafts).toEqual([
      {
        action: 'updateEntity',
        entityId: id(1),
        changes: {
          image: 'https://www.apple.com/iphone-17.jpg',
          imageAltText: 'iPhone 17 i Mist Blue',
        },
      },
    ]);
    expect(result.json().drafts).toEqual([
      expect.objectContaining({
        action: 'updateEntity',
        changes: {
          image: 'https://www.apple.com/iphone-17.jpg',
          imageAltText: 'iPhone 17 i Mist Blue',
        },
        now: {
          image: 'https://res.cloudinary.com/x/old.png',
          imageAltText: null,
          attributes: [{ key: 'color', name: 'Color', labels: [] }],
        },
      }),
    ]);
  });

  it('draft_entity_updates sends attribute values; the set shows them drafted and now', async () => {
    const { calls, call } = await connect((c) => {
      if (!at$(c, 'POST', '/entity-drafts')) return undefined;
      const body = c.body as { drafts: Record<string, unknown>[] };
      return { status: 201, json: changeSet(body.drafts) };
    });
    const result = await call('draft_entity_updates', {
      title: 'Colours of iPhone 17',
      summary: 'From apple.com',
      updates: [
        {
          entityId: id(1),
          changes: { attributes: { color: ['Black', 'Mist Blue'] } },
        },
      ],
    });
    expect(result.isError).toBe(false);
    const body = calls[0].body as { drafts: Record<string, unknown>[] };
    expect(body.drafts).toEqual([
      {
        action: 'updateEntity',
        entityId: id(1),
        changes: { attributes: { color: ['Black', 'Mist Blue'] } },
      },
    ]);
    expect(result.json().drafts).toEqual([
      expect.objectContaining({
        attributes: { color: ['Black', 'Mist Blue (new)'] },
        now: expect.objectContaining({
          attributes: [{ key: 'color', name: 'Color', labels: [] }],
        }) as unknown,
      }),
    ]);
  });

  it('draft_entity_updates changes only the image, its alt text and attribute values', async () => {
    const { calls, call } = await connect(() => undefined);
    const result = await call('draft_entity_updates', {
      changeSetId: id(50),
      updates: [{ entityId: id(1), changes: { name: 'Renamed' } }],
    });
    expect(result.isError).toBe(true);
    expect(calls).toHaveLength(0);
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
