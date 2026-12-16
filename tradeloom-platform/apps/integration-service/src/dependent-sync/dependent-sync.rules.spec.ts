import type { NodeSnapshot, ServiceSnapshot } from '@app/shared';
import {
  changedColumns,
  ENTITY_RULES,
  LOCATION_RULES,
  NODE_RULES,
  SERVICE_RULES,
  staleDependents,
} from './dependent-sync.rules';
import type { Change, DependencyRule, MappedSet } from './dependent-sync.rules';

// The source fields phoneneed.se's mapping sets send that come from other resources
const storeMappings: MappedSet[] = [
  {
    resourceType: 'entity',
    nodeTypeFilter: [],
    fields: ['name', 'image', 'children[].id', 'parent.id', 'nodes[].id'],
  },
  {
    resourceType: 'node',
    nodeTypeFilter: [],
    fields: ['title', 'image', 'id', 'relatedNodes[].id', 'nodeGroup.name'],
  },
  {
    resourceType: 'node',
    nodeTypeFilter: ['service'],
    fields: [
      'name',
      'entity.name',
      'entity.services[].id',
      'entity.id',
      'image',
      'parent.id',
      'children[].id',
      'relatedNodes[].id',
      'pathSlugs',
    ],
  },
  {
    resourceType: 'service',
    nodeTypeFilter: [],
    fields: ['name', 'price', 'entity.id', 'relatedServices[].id'],
  },
];

const updated = (...changed: string[]): Change => ({
  action: 'updated',
  changed: new Set(changed),
});

// The dependents (type + list) a change makes stale, with the node types they are limited to
function stale<S>(
  rules: DependencyRule<S>[],
  change: Change,
  mappings: MappedSet[] = storeMappings,
) {
  return rules.flatMap((rule) => {
    const result = staleDependents(rule, change, mappings);
    return result
      ? [
          `${rule.dependent}.${rule.field}${result.nodeTypeKeys ? ` [${result.nodeTypeKeys.join(',')}]` : ''}`,
        ]
      : [];
  });
}

describe('changedColumns', () => {
  const node = { name: 'a', slug: 'a', position: 1 } as unknown as NodeSnapshot;

  it('lists the columns an update changed, comparing JSON values', () => {
    expect(changedColumns(node, { ...node, slug: 'b' })).toEqual(
      new Set(['slug']),
    );
    expect(
      changedColumns({ metadata: { a: 1 } }, { metadata: { a: 1 } }),
    ).toEqual(new Set());
  });

  it('treats every column as changed when the publisher sent no snapshot', () => {
    expect(changedColumns(undefined, node)).toEqual(
      new Set(['name', 'slug', 'position']),
    );
  });
});

describe('staleDependents on the store’s mapping sets', () => {
  it('a new or deleted repair refreshes its device’s service node and sibling repairs', () => {
    for (const action of ['created', 'deleted'] as const) {
      expect(stale(SERVICE_RULES, { action, changed: new Set() })).toEqual([
        'node.entity.services [service]',
        'service.relatedServices',
      ]);
    }
  });

  it('a deactivated or reactivated repair leaves or rejoins its device’s list and its siblings’', () => {
    // The lists only reference repairs, but only offered ones (offeredServiceWhere)
    expect(stale(SERVICE_RULES, updated('isActive'))).toEqual([
      'node.entity.services [service]',
      'service.relatedServices',
    ]);
  });

  it('a price change refreshes nothing: the lists only reference repairs', () => {
    expect(stale(SERVICE_RULES, updated('price'))).toEqual([]);
  });

  it('a price change refreshes the other options of its type where they send priceFrom or a filled text', () => {
    const withFaq: MappedSet[] = [
      ...storeMappings,
      { resourceType: 'service', nodeTypeFilter: [], fields: ['faq'] },
    ];
    expect(stale(SERVICE_RULES, updated('price'), withFaq)).toEqual([
      'service.faq',
    ]);
    const withPriceFrom: MappedSet[] = [
      ...storeMappings,
      { resourceType: 'service', nodeTypeFilter: [], fields: ['priceFrom'] },
    ];
    expect(stale(SERVICE_RULES, updated('price'), withPriceFrom)).toEqual([
      'service.priceFrom',
    ]);
    expect(stale(SERVICE_RULES, updated('name'), withFaq)).toEqual([]);
  });

  it('a repair moved to another device or variant refreshes both owners', () => {
    expect(stale(SERVICE_RULES, updated('entityId'))).toEqual([
      'node.entity.services [service]',
      'service.relatedServices',
    ]);
    expect(stale(SERVICE_RULES, updated('entityVariantId'))).toEqual([
      'service.relatedServices',
    ]);
  });

  it('a renamed device refreshes its nodes (entity name), not its repairs', () => {
    expect(stale(ENTITY_RULES, updated('name'))).toEqual(['node.entity']);
  });

  it("a device's new image refreshes its pages and repairs that send their image", () => {
    // Pages send `image`: their own, else the device's (node.entity: they send
    // entity.name, and the rule counts any copied column)
    expect(stale(ENTITY_RULES, updated('image'))).toEqual([
      'node.entity',
      'node.image',
    ]);
    const withServiceImages: MappedSet[] = [
      ...storeMappings,
      {
        resourceType: 'service',
        nodeTypeFilter: [],
        fields: ['image', 'relatedServices[].image'],
      },
      {
        resourceType: 'node',
        nodeTypeFilter: ['service'],
        fields: ['entity.services[].image', 'relatedNodes[].image'],
      },
    ];
    expect(stale(ENTITY_RULES, updated('image'), withServiceImages)).toEqual([
      'node.entity',
      'node.image',
      'node.relatedNodes[].image',
      'node.entity.services[].image [service]',
      'service.image',
      'service.relatedServices[].image',
    ]);
    // A renamed device or new alt text: its pages that describe its image
    const withAltText: MappedSet[] = [
      { resourceType: 'node', nodeTypeFilter: [], fields: ['imageAltText'] },
    ];
    expect(stale(ENTITY_RULES, updated('name'), withAltText)).toEqual([
      'node.imageAltText',
    ]);
    expect(stale(ENTITY_RULES, updated('imageAltText'), withAltText)).toEqual([
      'node.imageAltText',
    ]);
    // `imageAltText` is not under `image`
    expect(
      stale(ENTITY_RULES, updated('image'), [
        { resourceType: 'node', nodeTypeFilter: [], fields: ['imageAltText'] },
      ]),
    ).toEqual([]);
  });

  it('a renamed device or new attribute values refresh its repairs when they send a text filled with them', () => {
    const withDescription: MappedSet[] = [
      ...storeMappings,
      {
        resourceType: 'service',
        nodeTypeFilter: [],
        fields: ['serviceTemplate.description', 'seoTitle'],
      },
    ];
    expect(stale(ENTITY_RULES, updated('name'), withDescription)).toEqual([
      'node.entity',
      'service.seoTitle',
      'service.serviceTemplate.description',
    ]);
    // {attribute.<key>} in the same texts
    expect(stale(ENTITY_RULES, updated('attributes'), withDescription)).toEqual(
      ['service.seoTitle', 'service.serviceTemplate.description'],
    );
    // An image change fills no text
    expect(stale(ENTITY_RULES, updated('image'), withDescription)).toEqual([
      'node.entity',
      'node.image',
    ]);
  });

  it('a renamed device or a new slug refreshes its repairs’ booking link where it is mapped', () => {
    const withBooking: MappedSet[] = [
      ...storeMappings,
      { resourceType: 'service', nodeTypeFilter: [], fields: ['bookingUrl'] },
    ];
    expect(stale(ENTITY_RULES, updated('name'), withBooking)).toEqual([
      'node.entity',
      'service.bookingUrl',
    ]);
    expect(stale(ENTITY_RULES, updated('slug'), withBooking)).toContain(
      'service.bookingUrl',
    );
    expect(stale(ENTITY_RULES, updated('image'), withBooking)).toEqual([
      'node.entity',
      'node.image',
    ]);
  });

  it('a device’s attribute change refreshes its repairs and nodes only where they send attributes', () => {
    expect(stale(ENTITY_RULES, updated('attributes'))).toEqual([]);
    const withAttributes: MappedSet[] = [
      ...storeMappings,
      {
        resourceType: 'service',
        nodeTypeFilter: [],
        fields: ['entity.attributes.model_numbers'],
      },
      {
        resourceType: 'node',
        nodeTypeFilter: ['service'],
        fields: ['entity.attributes.color'],
      },
    ];
    expect(stale(ENTITY_RULES, updated('attributes'), withAttributes)).toEqual([
      'node.entity.attributes',
      'service.entity.attributes',
    ]);
  });

  it('a new or moved entity refreshes its parent’s children', () => {
    expect(
      stale(ENTITY_RULES, { action: 'created', changed: new Set() }),
    ).toContain('entity.children');
    expect(stale(ENTITY_RULES, updated('parentId'))).toEqual([
      'entity.children',
    ]);
    expect(stale(ENTITY_RULES, updated('position'))).toEqual([
      'entity.children',
    ]);
  });

  it('a node description change refreshes nothing', () => {
    expect(stale(NODE_RULES, updated('descriptionHtml', 'title'))).toEqual([]);
  });

  it('a slug change refreshes the path slugs below it', () => {
    expect(stale(NODE_RULES, updated('slug'))).toEqual(['node.pathSlugs']);
  });

  it('a node linked to another device refreshes the old and new lists', () => {
    expect(stale(NODE_RULES, updated('entityId'))).toEqual([
      'node.relatedNodes',
      'entity.nodes',
    ]);
  });

  it('a moved node refreshes its old and new parent and the paths below it', () => {
    expect(stale(NODE_RULES, updated('parentId'))).toEqual([
      'node.children',
      'node.pathSlugs',
    ]);
  });
});

describe('staleDependents', () => {
  const rule = SERVICE_RULES[0];

  it('refreshes copied values (not only references) when they change', () => {
    const mappings: MappedSet[] = [
      {
        resourceType: 'node',
        nodeTypeFilter: [],
        fields: ['entity.services[].price'],
      },
    ];
    expect(staleDependents(rule, updated('price'), mappings)).toEqual({
      nodeTypeKeys: null,
    });
    expect(staleDependents(rule, updated('name'), mappings)).toEqual({
      nodeTypeKeys: null,
    });
    expect(staleDependents(rule, updated('image', 'name'), [])).toBeNull();
  });

  it('ignores mapping sets of other resource types and disabled lists', () => {
    const mappings: MappedSet[] = [
      {
        resourceType: 'service',
        nodeTypeFilter: [],
        fields: ['entity.services[].id'],
      },
      { resourceType: 'node', nodeTypeFilter: [], fields: ['entity.name'] },
    ];
    expect(
      staleDependents(
        rule,
        { action: 'created', changed: new Set() },
        mappings,
      ),
    ).toBeNull();
  });

  it('limits node dependents to the node types whose data carries services', () => {
    const mappings: MappedSet[] = [
      {
        resourceType: 'node',
        nodeTypeFilter: ['service'],
        fields: ['entity.services[].id'],
      },
      {
        resourceType: 'node',
        nodeTypeFilter: ['repair'],
        fields: ['entity.services[].id'],
      },
    ];
    expect(
      staleDependents(
        rule,
        { action: 'created', changed: new Set() },
        mappings,
      ),
    ).toEqual({ nodeTypeKeys: ['service', 'repair'] });
  });

  it('keeps a node’s own entity fields out of the entity rule’s services list', () => {
    const entityToNode = ENTITY_RULES.find(
      (r) => r.dependent === 'node' && r.field === 'entity',
    )!;
    const mappings: MappedSet[] = [
      {
        resourceType: 'node',
        nodeTypeFilter: [],
        fields: ['entity.services[].name'],
      },
    ];
    expect(staleDependents(entityToNode, updated('name'), mappings)).toBeNull();
  });
});

describe('dependency rule queries', () => {
  const prisma = {
    node: { findMany: jest.fn() },
    service: { findMany: jest.fn() },
    entity: { findMany: jest.fn() },
  };
  const context = <S>(owners: S[], nodeTypeKeys: string[] | null = null) => ({
    prisma: prisma as never,
    tenantId: 't1',
    resourceId: 'r1',
    owners,
    nodeTypeKeys,
  });
  beforeEach(() => jest.resetAllMocks());

  it('finds the device nodes of a repair’s old and new device, of the given types', async () => {
    prisma.node.findMany.mockResolvedValue([{ id: 'n1' }]);
    const owners = [
      { entityId: 'e2' },
      { entityId: 'e1' },
    ] as ServiceSnapshot[];
    await expect(
      SERVICE_RULES[0].find(context(owners, ['service'])),
    ).resolves.toEqual(['n1']);
    expect(prisma.node.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        entityId: { in: ['e2', 'e1'] },
        nodeType: { key: { in: ['service'] } },
      },
      select: { id: true },
    });
  });

  it("finds the pages without their own image when the entity's image changes", async () => {
    prisma.node.findMany.mockResolvedValue([{ id: 'n1' }]);
    const rule = ENTITY_RULES.find(
      (r) => r.dependent === 'node' && r.field === 'image',
    );
    await expect(rule?.find(context([]))).resolves.toEqual(['n1']);
    expect(prisma.node.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        entityId: 'r1',
        OR: [{ image: null }, { image: '' }],
      },
      select: { id: true },
    });
  });

  it('finds sibling repairs by device and variant, including no variant', async () => {
    prisma.service.findMany.mockResolvedValue([]);
    const owners = [
      { entityId: 'e1', entityVariantId: null },
    ] as ServiceSnapshot[];
    const siblings = SERVICE_RULES.find(
      (rule) => rule.field === 'relatedServices',
    );
    await siblings!.find(context(owners));
    expect(prisma.service.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        id: { not: 'r1' },
        OR: [{ entityId: 'e1', entityVariantId: null }],
      },
      select: { id: true },
    });
  });

  it('finds the other options of a repair’s type for its old and new owner', async () => {
    prisma.service.findMany.mockResolvedValue([{ id: 's2' }]);
    const owners = [
      { entityId: 'e1', entityVariantId: null, serviceTemplateId: 't-new' },
      { entityId: 'e1', entityVariantId: null, serviceTemplateId: 't-old' },
    ] as ServiceSnapshot[];
    const options = SERVICE_RULES.find(
      (rule) => rule.dependent === 'service' && rule.field === 'faq',
    );
    await expect(options!.find(context(owners))).resolves.toEqual(['s2']);
    expect(prisma.service.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        id: { not: 'r1' },
        OR: [
          { entityId: 'e1', entityVariantId: null, serviceTemplateId: 't-new' },
          { entityId: 'e1', entityVariantId: null, serviceTemplateId: 't-old' },
        ],
      },
      select: { id: true },
    });
  });

  it('walks every descendant for path slugs, once each', async () => {
    const pathRule = NODE_RULES.find((r) => r.field === 'pathSlugs')!;
    prisma.node.findMany
      .mockResolvedValueOnce([{ id: 'c1' }, { id: 'c2' }])
      .mockResolvedValueOnce([{ id: 'g1' }, { id: 'r1' }])
      .mockResolvedValueOnce([]);
    await expect(pathRule.find(context([]))).resolves.toEqual([
      'c1',
      'c2',
      'g1',
    ]);
    expect(prisma.node.findMany).toHaveBeenLastCalledWith({
      where: { tenantId: 't1', parentId: { in: ['g1'] } },
      select: { id: true },
    });
  });

  it('takes parents from the snapshots before and after', async () => {
    const childrenRule = NODE_RULES.find((r) => r.field === 'children')!;
    const owners = [
      { parentId: 'p2' },
      { parentId: 'p1' },
      { parentId: null },
    ] as NodeSnapshot[];
    await expect(childrenRule.find(context(owners))).resolves.toEqual([
      'p2',
      'p1',
    ]);
  });
});

describe('entity.parent on services (two levels up)', () => {
  const rule = ENTITY_RULES.find((r) => r.field === 'entity.parent')!;
  const sending = (fields: string[]): MappedSet[] => [
    { resourceType: 'service', nodeTypeFilter: [], fields },
  ];

  it('a series rename re-syncs its devices’ repairs only when they send the series name', () => {
    expect(
      staleDependents(rule, updated('name'), sending(['entity.parent.name'])),
    ).toEqual({ nodeTypeKeys: null });
    expect(
      staleDependents(rule, updated('image'), sending(['entity.parent.name'])),
    ).toBeNull();
    expect(
      staleDependents(rule, updated('name'), sending(['entity.parent.id'])),
    ).toBeNull();
  });

  it('finds the services of the entity’s children', async () => {
    const prisma = {
      service: { findMany: jest.fn().mockResolvedValue([{ id: 's1' }]) },
    };
    await expect(
      rule.find({
        prisma: prisma as never,
        tenantId: 't1',
        resourceId: 'series1',
        owners: [],
        nodeTypeKeys: null,
      }),
    ).resolves.toEqual(['s1']);
    expect(prisma.service.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', entity: { parentId: 'series1' } },
      select: { id: true },
    });
  });
});

describe('LOCATION_RULES', () => {
  const withJsonLd: MappedSet[] = [
    ...storeMappings,
    { resourceType: 'service', nodeTypeFilter: [], fields: ['jsonLd'] },
    { resourceType: 'node', nodeTypeFilter: [], fields: ['jsonLd'] },
  ];

  it('a new, moved or renamed location re-syncs the repairs and device pages sending structured data', () => {
    for (const change of [
      { action: 'created' as const, changed: new Set<string>() },
      updated('isActive'),
      updated('position'),
      updated('street'),
    ]) {
      expect(stale(LOCATION_RULES, change, withJsonLd)).toEqual([
        'service.jsonLd',
        'node.jsonLd',
      ]);
    }
  });

  it('opening hours, coordinates or contacts re-sync no repair', () => {
    expect(
      stale(
        LOCATION_RULES,
        updated('openingHours', 'latitude', 'phone'),
        withJsonLd,
      ),
    ).toEqual([]);
    expect(stale(LOCATION_RULES, updated('street'))).toEqual([]);
  });
});

describe('entityPages', () => {
  const withPages: MappedSet[] = [
    ...storeMappings,
    {
      resourceType: 'node',
      nodeTypeFilter: [],
      fields: ['entityPages.product[].id'],
    },
    {
      resourceType: 'service',
      nodeTypeFilter: [],
      fields: ['entityPages.product[].id'],
    },
  ];
  const pageRules = (change: Change) =>
    stale(NODE_RULES, change, withPages).filter((rule) =>
      rule.endsWith('entityPages'),
    );

  it('a page added, removed, moved to another device, group or type, or (de)activated re-syncs the device’s pages and repairs', () => {
    for (const change of [
      { action: 'created' as const, changed: new Set<string>() },
      { action: 'deleted' as const, changed: new Set<string>() },
      updated('entityId'),
      updated('nodeGroupId'),
      updated('nodeTypeId'),
      updated('isActive'),
      updated('position'),
    ]) {
      expect(pageRules(change)).toEqual([
        'node.entityPages',
        'service.entityPages',
      ]);
    }
  });

  it('a rename re-syncs none of them: the lists are references', () => {
    expect(pageRules(updated('name', 'title', 'slug'))).toEqual([]);
  });
});

describe('trade-in entries (a device’s own)', () => {
  const tradeInSet: MappedSet[] = [
    {
      resourceType: 'trade_in',
      nodeTypeFilter: [],
      fields: ['name', 'slug', 'maxPrice', 'tradeIn', 'entity.id'],
    },
  ];
  const tradeInRules = (change: Change, mappings = tradeInSet) =>
    stale(ENTITY_RULES, change, mappings).filter((rule) =>
      rule.startsWith('trade_in.'),
    );

  it('a renamed device, a new slug, a colour linked or a move re-syncs its entry', () => {
    expect(tradeInRules(updated('name'))).toEqual(['trade_in.name']);
    expect(tradeInRules(updated('slug'))).toEqual(['trade_in.slug']);
    expect(tradeInRules(updated('attributes'))).toEqual(['trade_in.tradeIn']);
    expect(tradeInRules(updated('parentId'))).toEqual(['trade_in.tradeIn']);
  });

  it('a deleted device re-syncs its entry, which removes it', () => {
    expect(
      tradeInRules({ action: 'deleted', changed: new Set<string>() }),
    ).toContain('trade_in.entity');
  });

  it('a new image or position re-syncs nothing, nor anything without a trade-in mapping set', () => {
    expect(tradeInRules(updated('image', 'position'))).toEqual([]);
    expect(tradeInRules(updated('name'), storeMappings)).toEqual([]);
  });

  it('finds the priced or synced devices of the entity and everything under it after a move', async () => {
    const prisma = {
      entity: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([{ id: 'iphone-15' }])
          .mockResolvedValueOnce([]),
      },
      tradeInBasePrice: {
        findMany: jest.fn().mockResolvedValue([{ entityId: 'iphone-15' }]),
      },
      // A device whose prices went: its entry is still in the store
      syncResource: {
        findMany: jest.fn().mockResolvedValue([{ resourceId: 'series' }]),
      },
    };
    const rule = ENTITY_RULES.find(
      (r) =>
        r.dependent === 'trade_in' &&
        r.field === 'tradeIn' &&
        r.copied.includes('parentId'),
    );
    await expect(
      rule?.find({
        prisma: prisma as never,
        tenantId: 't1',
        resourceId: 'series',
        owners: [],
        nodeTypeKeys: null,
      }),
    ).resolves.toEqual(['iphone-15', 'series']);
    expect(prisma.tradeInBasePrice.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', entityId: { in: ['series', 'iphone-15'] } },
      select: { entityId: true },
      distinct: ['entityId'],
    });
    expect(prisma.syncResource.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        resourceType: 'trade_in',
        resourceId: { in: ['series', 'iphone-15'] },
      },
      select: { resourceId: true },
    });
  });
});
