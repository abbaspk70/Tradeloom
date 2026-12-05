import { PAGE_SHOWN_FIELDS } from '@app/shared';
import type { LookupType } from '@app/shared';
import { staleDependents } from './dependent-sync.rules';
import type { DependencyRule, MappedSet } from './dependent-sync.rules';
import { LOOKUP_RULES } from './lookup.rules';

// The fields phoneneed.se's mapping sets send that come from lookups
const storeMappings: MappedSet[] = [
  {
    resourceType: 'entity',
    nodeTypeFilter: [],
    fields: ['name', 'entityType.key', 'children[].id', 'nodes[].id'],
  },
  {
    resourceType: 'node',
    nodeTypeFilter: [],
    fields: ['title', 'relatedNodes[].id', 'nodeGroup.name'],
  },
  {
    resourceType: 'node',
    nodeTypeFilter: ['service'],
    fields: [
      'name',
      'entity.services[].id',
      'nodeGroup.name',
      'nodeGroup.iconUrl',
      'relatedNodes[].id',
      'nodeType.key',
    ],
  },
  {
    resourceType: 'service',
    nodeTypeFilter: [],
    fields: [
      'name',
      'variantLabel',
      'serviceTemplate.name',
      'serviceTemplate.description',
      'serviceTemplate.ui.icon',
      'entityVariant.name',
      'relatedServices[].id',
    ],
  },
];

// The repair fields phase 1 of docs/design/repair-page-data.md maps
const withRepairDetails: MappedSet[] = storeMappings.map((set) =>
  set.resourceType === 'service'
    ? { ...set, fields: [...set.fields, 'warrantyLabel', 'durationLabel'] }
    : set,
);

// The dependents (type + field) an edit of these columns makes stale
const stale = (lookupType: LookupType, ...changed: string[]) =>
  staleWith(storeMappings, lookupType, ...changed);
const staleWith = (
  mappings: MappedSet[],
  lookupType: LookupType,
  ...changed: string[]
) =>
  (
    LOOKUP_RULES[lookupType] as unknown as DependencyRule<
      Record<string, unknown>
    >[]
  ).flatMap((rule) => {
    const result = staleDependents(
      rule,
      { action: 'updated', changed: new Set(changed) },
      mappings,
    );
    return result
      ? [
          `${rule.dependent}.${rule.field}${result.nodeTypeKeys ? ` [${result.nodeTypeKeys.join(',')}]` : ''}`,
        ]
      : [];
  });

describe('LOOKUP_RULES on the store’s mapping sets', () => {
  it('a template’s description or icon re-syncs its repairs only', () => {
    expect(stale('serviceTemplate', 'description')).toEqual([
      'service.serviceTemplate',
    ]);
    expect(stale('serviceTemplate', 'ui')).toEqual(['service.serviceTemplate']);
  });

  it('an icon change (iconUrl and the ui built from it) re-syncs repairs mapping either field', () => {
    // The store maps the old serviceTemplate.ui.icon
    expect(stale('serviceTemplate', 'iconUrl', 'ui')).toEqual([
      'service.serviceTemplate',
    ]);
    const newIcon: MappedSet[] = storeMappings.map((set) =>
      set.resourceType === 'service'
        ? {
            ...set,
            fields: set.fields.map((field) =>
              field === 'serviceTemplate.ui.icon'
                ? 'serviceTemplate.iconUrl'
                : field,
            ),
          }
        : set,
    );
    expect(staleWith(newIcon, 'serviceTemplate', 'iconUrl', 'ui')).toEqual([
      'service.serviceTemplate',
    ]);
    // Neither mapping is stale when only the other column changes
    expect(staleWith(newIcon, 'serviceTemplate', 'ui')).toEqual([]);
  });

  it('a template’s variant labels re-sync its repairs, and the lists ordered by them', () => {
    // The mapped description is filled per repair ({variant_name}), so it is stale;
    // the other mapped template fields (name, icon) did not change
    expect(stale('serviceTemplate', 'variantSchema')).toEqual([
      'service.serviceTemplate.description',
      'service.variantLabel',
      'service.relatedServices',
      'node.entity.services [service]',
    ]);
  });

  it('a template’s or part type’s warranty and time re-sync its repairs when mapped', () => {
    expect(
      staleWith(withRepairDetails, 'serviceTemplate', 'warrantyMonths'),
    ).toEqual(['service.serviceTemplate.description', 'service.warrantyLabel']);
    expect(
      staleWith(withRepairDetails, 'serviceTemplate', 'durationMinutes'),
    ).toEqual(['service.serviceTemplate.description', 'service.durationLabel']);
    expect(
      staleWith(withRepairDetails, 'serviceTemplate', 'variantSchema'),
    ).toEqual([
      'service.serviceTemplate.description',
      'service.variantLabel',
      'service.warrantyLabel',
      'service.durationLabel',
      'service.relatedServices',
      'node.entity.services [service]',
    ]);
    // Not mapped: only the description, which can show {warranty}
    expect(stale('serviceTemplate', 'warrantyMonths')).toEqual([
      'service.serviceTemplate.description',
    ]);
  });

  it('a template’s custom field values re-sync its repairs when one is mapped', () => {
    const withCustomField: MappedSet[] = storeMappings.map((set) =>
      set.resourceType === 'service'
        ? { ...set, fields: [...set.fields, 'customFields.symptoms'] }
        : set,
    );
    expect(
      staleWith(withCustomField, 'serviceTemplate', 'customFields'),
    ).toEqual(['service.customFields']);
    expect(stale('serviceTemplate', 'customFields')).toEqual([]);
  });

  it('deactivating a template takes its repairs out of the lists and device summaries', () => {
    expect(stale('serviceTemplate', 'isActive')).toEqual([
      'service.relatedServices',
      'node.entity.services [service]',
    ]);
    // A store mapping the device page's "från" price re-syncs it too
    const withSummary = storeMappings.map((set) =>
      set.resourceType === 'node' && set.nodeTypeFilter.includes('service')
        ? { ...set, fields: [...set.fields, 'priceFrom'] }
        : set,
    );
    expect(staleWith(withSummary, 'serviceTemplate', 'isActive')).toContain(
      'node.priceFrom [service]',
    );
  });

  it('deactivating a template hides its repairs’ own pages (status of a publishable type)', () => {
    // mappedSets adds PAGE_SHOWN_FIELDS to every metaobject mapping set
    const withPageStatus = storeMappings.map((set) => ({
      ...set,
      fields: [...set.fields, ...PAGE_SHOWN_FIELDS],
    }));
    expect(staleWith(withPageStatus, 'serviceTemplate', 'isActive')).toContain(
      'service.isOffered',
    );
    expect(staleWith(withPageStatus, 'serviceTemplate', 'name')).not.toContain(
      'service.isOffered',
    );
  });

  it('reordering templates re-sorts every device’s repair list', () => {
    expect(stale('serviceTemplate', 'position')).toEqual([
      'service.relatedServices',
      'node.entity.services [service]',
    ]);
  });

  it('a template key nobody maps re-syncs nothing', () => {
    expect(
      stale('serviceTemplate', 'slug', 'isPrimary', 'hasVariants'),
    ).toEqual([]);
  });

  it('a variant rename re-syncs its repairs', () => {
    // ...and the description, which can show {entity_variant_name}
    expect(stale('entityVariant', 'name')).toEqual([
      'service.serviceTemplate.description',
      'service.entityVariant',
    ]);
  });

  it('a group rename re-syncs its nodes; reordering groups re-sorts entities’ node lists', () => {
    expect(stale('nodeGroup', 'name')).toEqual(['node.nodeGroup']);
    expect(stale('nodeGroup', 'position')).toEqual(['entity.nodes']);
  });

  it('a type key change re-syncs the records showing it; a label nobody maps nothing', () => {
    expect(stale('nodeType', 'key')).toEqual(['node.nodeType']);
    expect(stale('entityType', 'key')).toEqual(['entity.entityType']);
    expect(stale('entityType', 'label')).toEqual([]);
  });
});

describe('LOOKUP_RULES queries', () => {
  const prisma = {
    service: { findMany: jest.fn() },
    node: { findMany: jest.fn() },
  };
  const context = (nodeTypeKeys: string[] | null = null) => ({
    prisma: prisma as never,
    tenantId: 't1',
    resourceId: 'tpl1',
    owners: [],
    nodeTypeKeys,
  });
  beforeEach(() => jest.resetAllMocks());

  it('finds the device pages of every device with a repair of the template', async () => {
    const rule = LOOKUP_RULES.serviceTemplate.find(
      (r) => r.field === 'entity.services',
    )!;
    prisma.service.findMany.mockResolvedValue([
      { entityId: 'iphone-6s' },
      { entityId: 'iphone-7' },
    ]);
    prisma.node.findMany.mockResolvedValue([{ id: 'laga-iphone-6s' }]);

    await expect(rule.find(context(['service']))).resolves.toEqual([
      'laga-iphone-6s',
    ]);
    expect(prisma.service.findMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', serviceTemplateId: 'tpl1' },
      select: { entityId: true },
      distinct: ['entityId'],
    });
    expect(prisma.node.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: 't1',
        entityId: { in: ['iphone-6s', 'iphone-7'] },
        nodeType: { key: { in: ['service'] } },
      },
      select: { id: true },
    });
  });

  it('queries nothing more when no device has the template', async () => {
    const rule = LOOKUP_RULES.serviceTemplate.find(
      (r) => r.field === 'entity.services',
    )!;
    prisma.service.findMany.mockResolvedValue([]);
    await expect(rule.find(context())).resolves.toEqual([]);
    expect(prisma.node.findMany).not.toHaveBeenCalled();
  });
});

describe('LOOKUP_RULES.businessProfile', () => {
  // phoneneed.se today: labels, FAQ and structured data on repairs
  const withProfileFields: MappedSet[] = storeMappings.map((set) =>
    set.resourceType === 'service'
      ? {
          ...set,
          fields: [
            ...set.fields,
            'warrantyLabel',
            'durationLabel',
            'faq',
            'jsonLd',
          ],
        }
      : set,
  );

  it('a language change re-syncs the repairs sending labels and filled texts', () => {
    expect(staleWith(withProfileFields, 'businessProfile', 'locale')).toEqual([
      'service.warrantyLabel',
      'service.durationLabel',
      'service.faq',
      'service.jsonLd',
      'service.serviceTemplate.description',
    ]);
  });

  it('a new phone number re-syncs only what shows the business', () => {
    expect(staleWith(withProfileFields, 'businessProfile', 'phone')).toEqual([
      'service.jsonLd',
    ]);
    const withPhone: MappedSet[] = [
      ...withProfileFields,
      {
        resourceType: 'node',
        nodeTypeFilter: ['service'],
        fields: ['business.phone', 'jsonLd'],
      },
    ];
    expect(staleWith(withPhone, 'businessProfile', 'phone')).toEqual([
      'service.jsonLd',
      'node.business',
      'node.jsonLd [service]',
    ]);
    expect(staleWith(withPhone, 'businessProfile', 'name')).toEqual([
      'service.jsonLd',
      'node.jsonLd [service]',
    ]);
  });

  it('a currency change re-syncs every price the shop sends', () => {
    const withPrices: MappedSet[] = [
      ...withProfileFields.map((set) =>
        set.resourceType === 'service'
          ? { ...set, fields: [...set.fields, 'currency'] }
          : set,
      ),
      {
        resourceType: 'node',
        nodeTypeFilter: ['service'],
        fields: ['entity.services[].currency', 'jsonLd'],
      },
    ];
    expect(staleWith(withPrices, 'businessProfile', 'currency')).toEqual([
      'service.currency',
      'service.faq',
      'service.jsonLd',
      'service.serviceTemplate.description',
      'node.entity.services [service]',
      'node.jsonLd [service]',
    ]);
  });

  it('nothing re-syncs where no profile value is sent', () => {
    expect(stale('businessProfile', 'locale', 'phone', 'bookingUrl')).toEqual([
      'service.serviceTemplate.description',
    ]);
  });
});

describe('LOOKUP_RULES.businessProfile on locations', () => {
  const withLocations: MappedSet[] = [
    ...storeMappings,
    {
      resourceType: 'location',
      nodeTypeFilter: [],
      fields: ['name', 'phone', 'openingHoursLabel', 'jsonLd'],
    },
  ];

  it('a language change re-syncs the hours text; a phone change the fallback and the structured data', () => {
    expect(staleWith(withLocations, 'businessProfile', 'locale')).toEqual(
      expect.arrayContaining(['location.openingHoursLabel', 'location.jsonLd']),
    );
    expect(
      staleWith(withLocations, 'businessProfile', 'phone').filter((field) =>
        field.startsWith('location.'),
      ),
    ).toEqual(['location.phone', 'location.jsonLd']);
    expect(
      staleWith(withLocations, 'businessProfile', 'bookingUrl').filter(
        (field) => field.startsWith('location.'),
      ),
    ).toEqual([]);
  });
});
