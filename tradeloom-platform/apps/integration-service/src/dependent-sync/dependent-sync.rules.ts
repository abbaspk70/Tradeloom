import { descendantIds } from '@app/shared';
import { FILLED_TEXT_FIELDS } from './lookup.rules';
import type {
  EntitySnapshot,
  EventAction,
  LocationSnapshot,
  NodeSnapshot,
  PrismaService,
  ResourceType,
  ServiceSnapshot,
} from '@app/shared';

export interface FindContext<S> {
  prisma: PrismaService;
  tenantId: string;
  resourceId: string;
  // The changed resource after and before the change (one of them for a create or delete)
  owners: S[];
  // Node types whose data includes services (null: all), for rules with filteredByNodeType
  nodeTypeKeys: string[] | null;
}

/**
 * One list or copied value in a dependent's sync data that comes from the changed
 * resource, e.g. a node's `entity.services` holds its device's repairs.
 */
export interface DependencyRule<S> {
  dependent: ResourceType;
  // Source field path in the dependent's data (as in FieldMapping.internalField)
  field: string;
  // Paths under `field` that come from other resources
  exclude?: string[];
  // Columns that decide whether the dependent holds the resource, and in which order
  membership: (keyof S & string)[];
  // Columns whose values the dependent copies
  copied: (keyof S & string)[];
  // Node data carries services only for the node types in a mapping set's nodeTypeFilter
  filteredByNodeType?: boolean;
  // The segment after `field` names the copied column (`serviceTemplate.description`
  // is the template's `description`), so a field is stale only when its column changed
  copiedByPath?: boolean;
  find(context: FindContext<S>): Promise<string[]>;
}

export interface MappedSet {
  resourceType: string;
  nodeTypeFilter: string[];
  fields: string[];
}

export interface Change {
  action: EventAction;
  changed: Set<string>;
}

// `serviceTemplate.ui.icon` under `serviceTemplate` → `ui`
const columnOf = (field: string, path: string): string =>
  field
    .slice(path.length)
    .replace(/^(\[\])?\./, '')
    .split(/[.[]/)[0];

const isUnder = (field: string, path: string): boolean =>
  field === path ||
  field.startsWith(`${path}.`) ||
  field.startsWith(`${path}[]`);

// A reference to the resource (`children[].id`, `entity.id`) only changes when the
// dependent gains or loses it, or the list is reordered
const isReference = (field: string, path: string): boolean =>
  field === `${path}.id` || field === `${path}[].id`;

/**
 * Columns that differ between the snapshot before and after an update. Without a
 * snapshot from before (bulk imports) every column counts as changed.
 */
export function changedColumns<S extends object>(
  previous: S | undefined,
  current: S | null,
): Set<string> {
  if (!previous || !current)
    return new Set(Object.keys(previous ?? current ?? {}));
  const before = previous as Record<string, unknown>;
  const after = current as Record<string, unknown>;
  return new Set(
    Object.keys(after).filter(
      (column) =>
        JSON.stringify(before[column]) !== JSON.stringify(after[column]),
    ),
  );
}

/**
 * Whether a change makes the rule's dependents stale, judged by the fields their
 * active mapping sets actually send. Returns null when nothing is stale, otherwise
 * the node types to limit the dependents to (null: all).
 */
export function staleDependents<S>(
  rule: DependencyRule<S>,
  change: Change,
  mappingSets: MappedSet[],
): { nodeTypeKeys: string[] | null } | null {
  const membershipChanged =
    change.action !== 'updated' ||
    rule.membership.some((column) => change.changed.has(column));
  const copiedChanged = rule.copied.some((column) =>
    change.changed.has(column),
  );
  if (!membershipChanged && !copiedChanged) return null;

  let stale = false;
  let allNodeTypes = false;
  const nodeTypeKeys = new Set<string>();
  for (const set of mappingSets) {
    if (set.resourceType !== rule.dependent) continue;
    const sendsChangedField = set.fields.some(
      (field) =>
        isUnder(field, rule.field) &&
        !rule.exclude?.some((path) => isUnder(field, path)) &&
        (membershipChanged ||
          (!isReference(field, rule.field) &&
            (!rule.copiedByPath ||
              change.changed.has(columnOf(field, rule.field))))),
    );
    if (!sendsChangedField) continue;
    stale = true;
    if (rule.filteredByNodeType && set.nodeTypeFilter.length > 0) {
      set.nodeTypeFilter.forEach((key) => nodeTypeKeys.add(key));
    } else {
      allNodeTypes = true;
    }
  }
  if (!stale) return null;
  return { nodeTypeKeys: allNodeTypes ? null : [...nodeTypeKeys] };
}

const present = (ids: (string | null)[]): string[] => [
  ...new Set(ids.filter((id): id is string => id !== null)),
];

const ids = (rows: { id: string }[]): string[] => rows.map((row) => row.id);

/**
 * The devices among `entityIds` with a trade-in entry to sync: those with a base
 * price, and those whose entry was synced before (deleted or left without prices:
 * their job removes the entry).
 */
async function tradeInEntries(
  prisma: PrismaService,
  tenantId: string,
  entityIds: string[],
): Promise<string[]> {
  if (entityIds.length === 0) return [];
  const [priced, synced] = await Promise.all([
    prisma.tradeInBasePrice.findMany({
      where: { tenantId, entityId: { in: entityIds } },
      select: { entityId: true },
      distinct: ['entityId'],
    }),
    prisma.syncResource.findMany({
      where: {
        tenantId,
        resourceType: 'trade_in',
        resourceId: { in: entityIds },
      },
      select: { resourceId: true },
    }),
  ]);
  return [
    ...new Set([
      ...priced.map((row) => row.entityId),
      ...synced.map((row) => row.resourceId),
    ]),
  ];
}

// A device's own trade-in entry copies its name and slug, and its asked and storage
// attribute values (its colours, its storage sizes' labels)
const ownTradeInEntry = (
  field: string,
  copied: (keyof EntitySnapshot)[],
): DependencyRule<EntitySnapshot> => ({
  dependent: 'trade_in',
  field,
  membership: [],
  copied,
  find: ({ prisma, tenantId, resourceId }) =>
    tradeInEntries(prisma, tenantId, [resourceId]),
});

// Columns of a node that node lists (relatedNodes, an entity's nodes) copy
const NODE_LIST_COLUMNS: (keyof NodeSnapshot)[] = [
  'name',
  'slug',
  'title',
  'shortDescription',
  'descriptionHtml',
  'image',
  'isActive',
  'isPrimary',
  'nodeTypeId',
];

// Columns of a service that service lists (a node's entity.services, relatedServices) copy
const SERVICE_LIST_COLUMNS: (keyof ServiceSnapshot)[] = [
  'name',
  'slug',
  'sku',
  'price',
  'isActive',
];

/**
 * What each change makes stale. Mirrors the data SourceDataService builds: when it
 * gains a field copied from another resource, add the rule here.
 */
export const ENTITY_RULES: DependencyRule<EntitySnapshot>[] = [
  {
    dependent: 'entity',
    field: 'children',
    membership: ['parentId', 'position'],
    copied: ['name', 'slug', 'image'],
    find: ({ owners }) =>
      Promise.resolve(present(owners.map((owner) => owner.parentId))),
  },
  {
    dependent: 'entity',
    field: 'parent',
    membership: [],
    copied: ['name', 'slug', 'image', 'entityTypeId'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.entity.findMany({
          where: { tenantId, parentId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    dependent: 'node',
    field: 'entity',
    exclude: ['entity.services', 'entity.attributes'],
    membership: [],
    copied: ['name', 'slug', 'image', 'imageAltText', 'entityTypeId'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.node.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    dependent: 'service',
    field: 'entity',
    exclude: ['entity.attributes'],
    membership: [],
    copied: [
      'name',
      'slug',
      'image',
      'imageAltText',
      'position',
      'entityTypeId',
      'parentId',
    ],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  // A page without its own image shows its entity's, and a service always does
  // (SourceDataService pageImage): the image fields of its pages and services
  {
    dependent: 'node',
    field: 'image',
    membership: [],
    copied: ['image'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.node.findMany({
          where: {
            tenantId,
            entityId: resourceId,
            OR: [{ image: null }, { image: '' }],
          },
          select: { id: true },
        }),
      ),
  },
  {
    // A page without its own alt text and image describes its entity's image
    dependent: 'node',
    field: 'imageAltText',
    membership: [],
    copied: ['imageAltText', 'name'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.node.findMany({
          where: {
            tenantId,
            entityId: resourceId,
            AND: [
              { OR: [{ imageAltText: null }, { imageAltText: '' }] },
              { OR: [{ image: null }, { image: '' }] },
            ],
          },
          select: { id: true },
        }),
      ),
  },
  {
    dependent: 'node',
    field: 'relatedNodes[].image',
    membership: [],
    copied: ['image'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.node.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    dependent: 'node',
    field: 'entity.services[].image',
    membership: [],
    copied: ['image'],
    filteredByNodeType: true,
    find: async ({ prisma, tenantId, resourceId, nodeTypeKeys }) =>
      ids(
        await prisma.node.findMany({
          where: {
            tenantId,
            entityId: resourceId,
            ...(nodeTypeKeys && { nodeType: { key: { in: nodeTypeKeys } } }),
          },
          select: { id: true },
        }),
      ),
  },
  {
    dependent: 'service',
    field: 'image',
    membership: [],
    copied: ['image'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    dependent: 'service',
    field: 'relatedServices[].image',
    membership: [],
    copied: ['image'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    // {entity_slug} / {entity_name} in a repair's booking link
    dependent: 'service',
    field: 'bookingUrl',
    membership: [],
    copied: ['name', 'slug'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  // {entity_name} in a repair's filled-in texts
  ...FILLED_TEXT_FIELDS.map((field): DependencyRule<EntitySnapshot> => ({
    dependent: 'service',
    field,
    membership: [],
    copied: ['name'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  })),
  {
    // A device's attribute value labels, on its nodes and repairs
    dependent: 'node',
    field: 'entity.attributes',
    membership: [],
    copied: ['attributes'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.node.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    dependent: 'service',
    field: 'entity.attributes',
    membership: [],
    copied: ['attributes'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId, entityId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    // A service's entity.parent is its device's series: two levels up
    dependent: 'service',
    field: 'entity.parent',
    membership: [],
    copied: ['name', 'slug', 'image'],
    copiedByPath: true,
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId, entity: { parentId: resourceId } },
          select: { id: true },
        }),
      ),
  },
  ownTradeInEntry('name', ['name']),
  ownTradeInEntry('slug', ['slug']),
  ownTradeInEntry('entity', ['name', 'slug']),
  ownTradeInEntry('tradeIn', ['attributes']),
  {
    // The percentages that apply follow the device's chain (device, series, brand):
    // moving an entity changes them for it and everything under it
    dependent: 'trade_in',
    field: 'tradeIn',
    membership: [],
    copied: ['parentId'],
    find: async ({ prisma, tenantId, resourceId }) =>
      tradeInEntries(prisma, tenantId, [
        resourceId,
        ...(await descendantIds(resourceId, async (parentIds) =>
          ids(
            await prisma.entity.findMany({
              where: { tenantId, parentId: { in: parentIds } },
              select: { id: true },
            }),
          ),
        )),
      ]),
  },
];

// The pages of an entity's other nodes and of its services list its active nodes by
// type, in group and page order (entityPages); references only, so only membership
// counts
const ENTITY_PAGES_MEMBERSHIP: (keyof NodeSnapshot)[] = [
  'entityId',
  'nodeTypeId',
  'nodeGroupId',
  'isActive',
  'position',
];

export const NODE_RULES: DependencyRule<NodeSnapshot>[] = [
  {
    dependent: 'node',
    field: 'entityPages',
    membership: ENTITY_PAGES_MEMBERSHIP,
    copied: [],
    find: async ({ prisma, tenantId, resourceId, owners }) => {
      const entityIds = present(owners.map((owner) => owner.entityId));
      if (entityIds.length === 0) return [];
      return ids(
        await prisma.node.findMany({
          where: {
            tenantId,
            id: { not: resourceId },
            entityId: { in: entityIds },
          },
          select: { id: true },
        }),
      );
    },
  },
  {
    dependent: 'service',
    field: 'entityPages',
    membership: ENTITY_PAGES_MEMBERSHIP,
    copied: [],
    find: async ({ prisma, tenantId, owners }) => {
      const entityIds = present(owners.map((owner) => owner.entityId));
      if (entityIds.length === 0) return [];
      return ids(
        await prisma.service.findMany({
          where: { tenantId, entityId: { in: entityIds } },
          select: { id: true },
        }),
      );
    },
  },
  {
    dependent: 'node',
    field: 'children',
    membership: ['parentId', 'position'],
    copied: ['name', 'slug'],
    find: ({ owners }) =>
      Promise.resolve(present(owners.map((owner) => owner.parentId))),
  },
  {
    dependent: 'node',
    field: 'parent',
    membership: [],
    copied: ['name', 'slug'],
    find: async ({ prisma, tenantId, resourceId }) =>
      ids(
        await prisma.node.findMany({
          where: { tenantId, parentId: resourceId },
          select: { id: true },
        }),
      ),
  },
  {
    // Every descendant's path runs through this node
    dependent: 'node',
    field: 'pathSlugs',
    membership: [],
    copied: ['slug', 'parentId'],
    find: ({ prisma, tenantId, resourceId }) =>
      descendantIds(resourceId, async (parentIds) =>
        ids(
          await prisma.node.findMany({
            where: { tenantId, parentId: { in: parentIds } },
            select: { id: true },
          }),
        ),
      ),
  },
  {
    dependent: 'node',
    field: 'relatedNodes',
    membership: ['entityId', 'nodeGroupId', 'position'],
    copied: NODE_LIST_COLUMNS,
    find: async ({ prisma, tenantId, resourceId, owners }) => {
      const groups = owners.flatMap((owner) =>
        owner.entityId && owner.nodeGroupId
          ? [{ entityId: owner.entityId, nodeGroupId: owner.nodeGroupId }]
          : [],
      );
      if (groups.length === 0) return [];
      return ids(
        await prisma.node.findMany({
          where: { tenantId, id: { not: resourceId }, OR: groups },
          select: { id: true },
        }),
      );
    },
  },
  {
    // An entity lists its nodes ordered by node group
    dependent: 'entity',
    field: 'nodes',
    membership: ['entityId', 'nodeGroupId'],
    copied: [
      ...NODE_LIST_COLUMNS,
      'seoTitle',
      'seoDescription',
      'isMenuItem',
      'position',
    ],
    find: ({ owners }) =>
      Promise.resolve(present(owners.map((owner) => owner.entityId))),
  },
];

export const SERVICE_RULES: DependencyRule<ServiceSnapshot>[] = [
  {
    // e.g. a device's service-node page lists its offered repairs (offeredServiceWhere)
    dependent: 'node',
    field: 'entity.services',
    membership: [
      'entityId',
      'serviceTemplateId',
      'serviceOptionId',
      'isActive',
    ],
    copied: [...SERVICE_LIST_COLUMNS, 'entityVariantId'],
    filteredByNodeType: true,
    find: async ({ prisma, tenantId, owners, nodeTypeKeys }) =>
      ids(
        await prisma.node.findMany({
          where: {
            tenantId,
            entityId: { in: present(owners.map((owner) => owner.entityId)) },
            ...(nodeTypeKeys && { nodeType: { key: { in: nodeTypeKeys } } }),
          },
          select: { id: true },
        }),
      ),
  },
  // A device page's "från" price, repair count and structured data (repairPriceSummary,
  // deviceRepairsJsonLd) come from its active priced repairs
  ...(['priceFrom', 'repairCount', 'jsonLd'] as const).map(
    (field): DependencyRule<ServiceSnapshot> => ({
      dependent: 'node',
      field,
      membership: ['entityId'],
      copied: ['price', 'isActive', 'name'],
      filteredByNodeType: true,
      find: async ({ prisma, tenantId, owners, nodeTypeKeys }) =>
        ids(
          await prisma.node.findMany({
            where: {
              tenantId,
              entityId: {
                in: present(owners.map((owner) => owner.entityId)),
              },
              ...(nodeTypeKeys && { nodeType: { key: { in: nodeTypeKeys } } }),
            },
            select: { id: true },
          }),
        ),
    }),
  ),
  {
    dependent: 'service',
    field: 'relatedServices',
    membership: [
      'entityId',
      'entityVariantId',
      'serviceTemplateId',
      'serviceOptionId',
      'isActive',
    ],
    copied: SERVICE_LIST_COLUMNS,
    find: async ({ prisma, tenantId, resourceId, owners }) =>
      ids(
        await prisma.service.findMany({
          where: {
            tenantId,
            id: { not: resourceId },
            OR: owners.map((owner) => ({
              entityId: owner.entityId,
              entityVariantId: owner.entityVariantId,
            })),
          },
          select: { id: true },
        }),
      ),
  },
  // A repair's priceFrom / priceTo (its type's price range for the device and variant),
  // and its texts filled with {price_from}, come from the other options of its type
  ...(['priceFrom', 'priceTo', ...FILLED_TEXT_FIELDS] as const).map(
    (field): DependencyRule<ServiceSnapshot> => ({
      dependent: 'service',
      field,
      membership: [
        'entityId',
        'entityVariantId',
        'serviceTemplateId',
        'isActive',
      ],
      copied: ['price'],
      find: async ({ prisma, tenantId, resourceId, owners }) =>
        ids(
          await prisma.service.findMany({
            where: {
              tenantId,
              id: { not: resourceId },
              OR: owners.map((owner) => ({
                entityId: owner.entityId,
                entityVariantId: owner.entityVariantId,
                serviceTemplateId: owner.serviceTemplateId,
              })),
            },
            select: { id: true },
          }),
        ),
    }),
  ),
];

// Columns of a location that structured data copies (availableAtOrFrom)
const LOCATION_PLACE_COLUMNS: (keyof LocationSnapshot)[] = [
  'name',
  'street',
  'postalCode',
  'city',
  'country',
];

export const LOCATION_RULES: DependencyRule<LocationSnapshot>[] = [
  {
    // Every repair is offered at every active location, in display order
    dependent: 'service',
    field: 'jsonLd',
    membership: ['isActive', 'position'],
    copied: LOCATION_PLACE_COLUMNS,
    find: async ({ prisma, tenantId }) =>
      ids(
        await prisma.service.findMany({
          where: { tenantId },
          select: { id: true },
        }),
      ),
  },
  {
    // A device page's structured data names them too, when it has a priced repair
    // (deviceRepairsJsonLd; product and service pages of a device both carry it)
    dependent: 'node',
    field: 'jsonLd',
    membership: ['isActive', 'position'],
    copied: LOCATION_PLACE_COLUMNS,
    find: async ({ prisma, tenantId }) =>
      ids(
        await prisma.node.findMany({
          where: {
            tenantId,
            entity: {
              services: { some: { isActive: true, price: { not: null } } },
            },
          },
          select: { id: true },
        }),
      ),
  },
];
