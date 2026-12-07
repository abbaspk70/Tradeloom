import { tradeInDeviceIds } from '@app/shared';
import type {
  LOOKUP_SYNCED_COLUMNS,
  LookupType,
  PrismaService,
} from '@app/shared';
import type { DependencyRule } from './dependent-sync.rules';
import { TRADE_IN_TEXT_FIELDS, tradeInEntries } from './trade-in-entries';

// A lookup's synced columns, as the keys a rule's membership and copied lists name
type Columns<T extends LookupType> = Record<
  (typeof LOOKUP_SYNCED_COLUMNS)[T][number],
  unknown
>;

const ids = (rows: { id: string }[]): string[] => rows.map((row) => row.id);

// Entities that have a service of this template (or variant): their nodes list it
async function entitiesWithServices(
  prisma: PrismaService,
  tenantId: string,
  where: { serviceTemplateId: string } | { entityVariantId: string },
): Promise<string[]> {
  const rows = await prisma.service.findMany({
    where: { tenantId, ...where },
    select: { entityId: true },
    distinct: ['entityId'],
  });
  return rows.map((row) => row.entityId);
}

async function nodesOfEntities(
  prisma: PrismaService,
  tenantId: string,
  entityIds: string[],
  nodeTypeKeys: string[] | null,
): Promise<string[]> {
  if (entityIds.length === 0) return [];
  return ids(
    await prisma.node.findMany({
      where: {
        tenantId,
        entityId: { in: entityIds },
        ...(nodeTypeKeys && { nodeType: { key: { in: nodeTypeKeys } } }),
      },
      select: { id: true },
    }),
  );
}

async function servicesOfEntities(
  prisma: PrismaService,
  tenantId: string,
  entityIds: string[],
): Promise<string[]> {
  if (entityIds.length === 0) return [];
  return ids(
    await prisma.service.findMany({
      where: { tenantId, entityId: { in: entityIds } },
      select: { id: true },
    }),
  );
}

// Entities that list a node of this group or type (an entity's `nodes`)
async function entitiesWithNodes(
  prisma: PrismaService,
  tenantId: string,
  where: { nodeGroupId: string } | { nodeTypeId: string },
): Promise<string[]> {
  const rows = await prisma.node.findMany({
    where: { tenantId, ...where, entityId: { not: null } },
    select: { entityId: true },
    distinct: ['entityId'],
  });
  return rows.flatMap((row) => (row.entityId ? [row.entityId] : []));
}

// Every node and service of the entities that have a node of this group or type:
// their entityPages are ordered by group and keyed by type
const ENTITY_PAGES_DEPENDENTS = ['node', 'service'] as const;
async function entityPagesDependents(
  prisma: PrismaService,
  tenantId: string,
  dependent: (typeof ENTITY_PAGES_DEPENDENTS)[number],
  where: { nodeGroupId: string } | { nodeTypeId: string },
): Promise<string[]> {
  const entityIds = await entitiesWithNodes(prisma, tenantId, where);
  if (entityIds.length === 0) return [];
  const query = {
    where: { tenantId, entityId: { in: entityIds } },
    select: { id: true },
  };
  return ids(
    dependent === 'node'
      ? await prisma.node.findMany(query)
      : await prisma.service.findMany(query),
  );
}

// A repair's resolved warranty and repair time (repairDetails): from its part type
// in variantSchema, else the template's own column
const REPAIR_DETAIL_FIELDS: [string, (keyof Columns<'serviceTemplate'>)[]][] = [
  ['warrantyMonths', ['warrantyMonths']],
  ['warrantyLabel', ['warrantyMonths']],
  // Both ends come from the same level, so either column moves both
  ['durationMinutes', ['durationMinutes', 'durationMaxMinutes']],
  ['durationMaxMinutes', ['durationMinutes', 'durationMaxMinutes']],
  ['durationLabel', ['durationMinutes', 'durationMaxMinutes']],
];

// A repair's filled-in texts (repairTexts) and the template columns each is built
// from, besides the placeholders' sources: the template's name and part types
// (template_name, variant_name, warranty, duration)
const REPAIR_TEXT_FIELDS: [string, (keyof Columns<'serviceTemplate'>)[]][] = [
  ['descriptionHtml', ['description']],
  ['partDescription', []],
  ['seoTitle', ['seoTitleTemplate']],
  ['seoDescription', ['seoDescriptionTemplate']],
  ['customFields', ['customFields']],
  ['faq', ['faq']],
  // Built from the repair's SEO description and FAQ (repairJsonLd)
  ['jsonLd', ['faq', 'seoDescriptionTemplate']],
];
// Every field of a repair's data with placeholders filled from other records: the
// texts above, and the template description the Shopify adapter fills itself
export const FILLED_TEXT_FIELDS = [
  ...REPAIR_TEXT_FIELDS.map(([field]) => field),
  'serviceTemplate.description',
];
const PLACEHOLDER_COLUMNS: (keyof Columns<'serviceTemplate'>)[] = [
  'name',
  'variantSchema',
  'warrantyMonths',
  'durationMinutes',
  'durationMaxMinutes',
];

const SERVICE_TEMPLATE_COLUMNS: (keyof Columns<'serviceTemplate'>)[] = [
  'key',
  'name',
  'slug',
  'position',
  'hasVariants',
  'description',
  'variantSchema',
  'iconUrl',
  'ui',
  'seoTitleTemplate',
  'seoDescriptionTemplate',
  'faq',
  'customFields',
];

/**
 * What a lookup edit makes stale, per lookup type: the fields of entity, node and
 * service data that copy the lookup (see SourceDataService) and how to find the
 * records holding them. `resourceId` is the lookup's id. Lists ordered by a lookup
 * (repairs by template position, nodes by group position) have a membership-only
 * rule on the whole list: reordering changes even reference-only mappings.
 */
// The profile's columns sync data copies into `business` (toBusinessSyncData)
const BUSINESS_COLUMNS: (keyof Columns<'businessProfile'>)[] = [
  'name',
  'website',
  'email',
  'phone',
  'locale',
];

const allServices = async ({
  prisma,
  tenantId,
}: {
  prisma: PrismaService;
  tenantId: string;
}): Promise<string[]> =>
  ids(
    await prisma.service.findMany({
      where: { tenantId },
      select: { id: true },
    }),
  );

export const LOOKUP_RULES: {
  [T in LookupType]: DependencyRule<Columns<T>>[];
} = {
  serviceTemplate: [
    {
      dependent: 'service',
      field: 'serviceTemplate',
      membership: [],
      copied: SERVICE_TEMPLATE_COLUMNS,
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.service.findMany({
            where: { tenantId, serviceTemplateId: resourceId },
            select: { id: true },
          }),
        ),
    },
    ...REPAIR_TEXT_FIELDS.map(
      ([field, columns]): DependencyRule<Columns<'serviceTemplate'>> => ({
        dependent: 'service',
        field,
        membership: [],
        copied: [...columns, ...PLACEHOLDER_COLUMNS],
        find: async ({ prisma, tenantId, resourceId }) =>
          ids(
            await prisma.service.findMany({
              where: { tenantId, serviceTemplateId: resourceId },
              select: { id: true },
            }),
          ),
      }),
    ),
    {
      // The adapter fills the template's own description per repair
      dependent: 'service',
      field: 'serviceTemplate.description',
      membership: [],
      copied: PLACEHOLDER_COLUMNS,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.service.findMany({
            where: { tenantId, serviceTemplateId: resourceId },
            select: { id: true },
          }),
        ),
    },
    {
      // Computed from the template's variantSchema
      dependent: 'service',
      field: 'variantLabel',
      membership: [],
      copied: ['variantSchema'],
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.service.findMany({
            where: { tenantId, serviceTemplateId: resourceId },
            select: { id: true },
          }),
        ),
    },
    ...REPAIR_DETAIL_FIELDS.map(
      ([field, columns]): DependencyRule<Columns<'serviceTemplate'>> => ({
        dependent: 'service',
        field,
        membership: [],
        copied: ['variantSchema', ...columns],
        find: async ({ prisma, tenantId, resourceId }) =>
          ids(
            await prisma.service.findMany({
              where: { tenantId, serviceTemplateId: resourceId },
              select: { id: true },
            }),
          ),
      }),
    ),
    {
      // A repair is offered only while its type is active (its own page's status)
      dependent: 'service',
      field: 'isOffered',
      membership: [],
      copied: ['isActive'],
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.service.findMany({
            where: { tenantId, serviceTemplateId: resourceId },
            select: { id: true },
          }),
        ),
    },
    {
      // Sorted by template position, then variant option position; only active types
      dependent: 'service',
      field: 'relatedServices',
      membership: ['position', 'variantSchema', 'isActive'],
      copied: [],
      find: async ({ prisma, tenantId, resourceId }) =>
        servicesOfEntities(
          prisma,
          tenantId,
          await entitiesWithServices(prisma, tenantId, {
            serviceTemplateId: resourceId,
          }),
        ),
    },
    {
      dependent: 'service',
      field: 'relatedServices[].serviceTemplate',
      membership: [],
      copied: ['key', 'name', 'position', 'variantSchema'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        servicesOfEntities(
          prisma,
          tenantId,
          await entitiesWithServices(prisma, tenantId, {
            serviceTemplateId: resourceId,
          }),
        ),
    },
    {
      // A device page lists its repairs in template order, of active types only
      dependent: 'node',
      field: 'entity.services',
      membership: ['position', 'variantSchema', 'isActive'],
      copied: [],
      filteredByNodeType: true,
      find: async ({ prisma, tenantId, resourceId, nodeTypeKeys }) =>
        nodesOfEntities(
          prisma,
          tenantId,
          await entitiesWithServices(prisma, tenantId, {
            serviceTemplateId: resourceId,
          }),
          nodeTypeKeys,
        ),
    },
    // A device page's "från" price, repair count and structured data count only the
    // repairs of active types
    ...(['priceFrom', 'repairCount', 'jsonLd'] as const).map(
      (field): DependencyRule<Columns<'serviceTemplate'>> => ({
        dependent: 'node',
        field,
        membership: ['isActive'],
        copied: [],
        filteredByNodeType: true,
        find: async ({ prisma, tenantId, resourceId, nodeTypeKeys }) =>
          nodesOfEntities(
            prisma,
            tenantId,
            await entitiesWithServices(prisma, tenantId, {
              serviceTemplateId: resourceId,
            }),
            nodeTypeKeys,
          ),
      }),
    ),
    {
      dependent: 'node',
      field: 'entity.services[].serviceTemplate',
      membership: [],
      copied: ['key', 'name', 'position'],
      copiedByPath: true,
      filteredByNodeType: true,
      find: async ({ prisma, tenantId, resourceId, nodeTypeKeys }) =>
        nodesOfEntities(
          prisma,
          tenantId,
          await entitiesWithServices(prisma, tenantId, {
            serviceTemplateId: resourceId,
          }),
          nodeTypeKeys,
        ),
    },
  ],
  entityVariant: [
    // {entity_variant_name} in a repair's texts
    ...FILLED_TEXT_FIELDS.map(
      (field): DependencyRule<Columns<'entityVariant'>> => ({
        dependent: 'service',
        field,
        membership: [],
        copied: ['name'],
        find: async ({ prisma, tenantId, resourceId }) =>
          ids(
            await prisma.service.findMany({
              where: { tenantId, entityVariantId: resourceId },
              select: { id: true },
            }),
          ),
      }),
    ),
    {
      dependent: 'service',
      field: 'entityVariant',
      membership: [],
      copied: ['name', 'slug'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.service.findMany({
            where: { tenantId, entityVariantId: resourceId },
            select: { id: true },
          }),
        ),
    },
    {
      dependent: 'node',
      field: 'entity.services[].entityVariant',
      membership: [],
      copied: ['name'],
      copiedByPath: true,
      filteredByNodeType: true,
      find: async ({ prisma, tenantId, resourceId, nodeTypeKeys }) =>
        nodesOfEntities(
          prisma,
          tenantId,
          await entitiesWithServices(prisma, tenantId, {
            entityVariantId: resourceId,
          }),
          nodeTypeKeys,
        ),
    },
  ],
  nodeGroup: [
    ...ENTITY_PAGES_DEPENDENTS.map(
      (dependent): DependencyRule<Columns<'nodeGroup'>> => ({
        dependent,
        field: 'entityPages',
        membership: ['position'],
        copied: [],
        find: ({ prisma, tenantId, resourceId }) =>
          entityPagesDependents(prisma, tenantId, dependent, {
            nodeGroupId: resourceId,
          }),
      }),
    ),
    {
      dependent: 'node',
      field: 'nodeGroup',
      membership: [],
      copied: ['name', 'iconUrl'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.node.findMany({
            where: { tenantId, nodeGroupId: resourceId },
            select: { id: true },
          }),
        ),
    },
    {
      // An entity lists its nodes in group order
      dependent: 'entity',
      field: 'nodes',
      membership: ['position'],
      copied: [],
      find: ({ prisma, tenantId, resourceId }) =>
        entitiesWithNodes(prisma, tenantId, { nodeGroupId: resourceId }),
    },
    {
      dependent: 'entity',
      field: 'nodes[].nodeGroup',
      membership: [],
      copied: ['name', 'iconUrl', 'position'],
      copiedByPath: true,
      find: ({ prisma, tenantId, resourceId }) =>
        entitiesWithNodes(prisma, tenantId, { nodeGroupId: resourceId }),
    },
  ],
  nodeType: [
    // The lists are keyed by the type's key
    ...ENTITY_PAGES_DEPENDENTS.map(
      (dependent): DependencyRule<Columns<'nodeType'>> => ({
        dependent,
        field: 'entityPages',
        membership: ['key'],
        copied: [],
        find: ({ prisma, tenantId, resourceId }) =>
          entityPagesDependents(prisma, tenantId, dependent, {
            nodeTypeId: resourceId,
          }),
      }),
    ),
    {
      dependent: 'node',
      field: 'nodeType',
      membership: [],
      copied: ['key', 'label', 'description'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.node.findMany({
            where: { tenantId, nodeTypeId: resourceId },
            select: { id: true },
          }),
        ),
    },
    {
      // Nodes of the same entity and group list each other with their type
      dependent: 'node',
      field: 'relatedNodes[].nodeType',
      membership: [],
      copied: ['key', 'label'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) => {
        const groups = await prisma.node.findMany({
          where: {
            tenantId,
            nodeTypeId: resourceId,
            entityId: { not: null },
            nodeGroupId: { not: null },
          },
          select: { entityId: true, nodeGroupId: true },
          distinct: ['entityId', 'nodeGroupId'],
        });
        if (groups.length === 0) return [];
        return ids(
          await prisma.node.findMany({
            where: {
              tenantId,
              OR: groups.map((group) => ({
                entityId: group.entityId,
                nodeGroupId: group.nodeGroupId,
              })),
            },
            select: { id: true },
          }),
        );
      },
    },
    {
      dependent: 'entity',
      field: 'nodes[].nodeType',
      membership: [],
      copied: ['key', 'label'],
      copiedByPath: true,
      find: ({ prisma, tenantId, resourceId }) =>
        entitiesWithNodes(prisma, tenantId, { nodeTypeId: resourceId }),
    },
  ],
  entityType: [
    {
      dependent: 'entity',
      field: 'entityType',
      membership: [],
      copied: ['key', 'label'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.entity.findMany({
            where: { tenantId, entityTypeId: resourceId },
            select: { id: true },
          }),
        ),
    },
    {
      dependent: 'entity',
      field: 'parent.entityType',
      membership: [],
      copied: ['key', 'label'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.entity.findMany({
            where: { tenantId, parent: { entityTypeId: resourceId } },
            select: { id: true },
          }),
        ),
    },
    {
      dependent: 'node',
      field: 'entity.entityType',
      membership: [],
      copied: ['key', 'label'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.node.findMany({
            where: { tenantId, entity: { entityTypeId: resourceId } },
            select: { id: true },
          }),
        ),
    },
    {
      dependent: 'service',
      field: 'entity.entityType',
      membership: [],
      copied: ['key', 'label'],
      copiedByPath: true,
      find: async ({ prisma, tenantId, resourceId }) =>
        ids(
          await prisma.service.findMany({
            where: { tenantId, entity: { entityTypeId: resourceId } },
            select: { id: true },
          }),
        ),
    },
  ],
  // One profile per tenant: its records are every service, node and location
  businessProfile: [
    // A location carries the business, falls back to its phone and e-mail, writes
    // its hours in the profile's language and names it in its structured data
    ...(
      [
        ['business', BUSINESS_COLUMNS],
        ['phone', ['phone']],
        ['email', ['email']],
        ['openingHoursLabel', ['locale']],
        ['jsonLd', BUSINESS_COLUMNS],
      ] as const
    ).map(([field, copied]): DependencyRule<Columns<'businessProfile'>> => ({
      dependent: 'location',
      field,
      membership: [],
      copied: [...copied],
      copiedByPath: field === 'business',
      find: async ({ prisma, tenantId }) =>
        ids(
          await prisma.shopLocation.findMany({
            where: { tenantId },
            select: { id: true },
          }),
        ),
    })),
    {
      // Every price a repair sends is in the shop's currency
      dependent: 'service',
      field: 'currency',
      membership: [],
      copied: ['currency'],
      find: allServices,
    },
    // A trade-in page's {max_price} is in the shop's language and currency
    ...TRADE_IN_TEXT_FIELDS.map(
      (field): DependencyRule<Columns<'businessProfile'>> => ({
        dependent: 'trade_in',
        field,
        membership: [],
        copied: ['locale', 'currency'],
        find: async ({ prisma, tenantId }) =>
          tradeInEntries(
            prisma,
            tenantId,
            await tradeInDeviceIds(prisma, tenantId),
          ),
      }),
    ),
    ...(['business', 'bookingUrl'] as const).map(
      (field): DependencyRule<Columns<'businessProfile'>> => ({
        dependent: 'service',
        field,
        membership: [],
        copied: field === 'business' ? BUSINESS_COLUMNS : ['bookingUrl'],
        copiedByPath: field === 'business',
        find: allServices,
      }),
    ),
    // Labels and filled texts follow the language; {booking_url} the link; the
    // structured data names the business as provider
    ...REPAIR_DETAIL_FIELDS.map(
      ([field]): DependencyRule<Columns<'businessProfile'>> => ({
        dependent: 'service',
        field,
        membership: [],
        copied: ['locale'],
        find: allServices,
      }),
    ),
    ...FILLED_TEXT_FIELDS.map(
      (field): DependencyRule<Columns<'businessProfile'>> => ({
        dependent: 'service',
        field,
        membership: [],
        // Filled prices ("från 1 290 kr") and offers name the currency
        copied:
          field === 'jsonLd'
            ? [...BUSINESS_COLUMNS, 'bookingUrl', 'currency']
            : ['locale', 'bookingUrl', 'currency'],
        find: allServices,
      }),
    ),
    {
      dependent: 'node',
      field: 'business',
      membership: [],
      copied: BUSINESS_COLUMNS,
      copiedByPath: true,
      find: async ({ prisma, tenantId }) =>
        ids(
          await prisma.node.findMany({
            where: { tenantId },
            select: { id: true },
          }),
        ),
    },
    {
      // A device page's services carry the shop's currency
      dependent: 'node',
      field: 'entity.services',
      membership: [],
      copied: ['currency'],
      filteredByNodeType: true,
      find: async ({ prisma, tenantId, nodeTypeKeys }) =>
        ids(
          await prisma.node.findMany({
            where: {
              tenantId,
              entityId: { not: null },
              ...(nodeTypeKeys && { nodeType: { key: { in: nodeTypeKeys } } }),
            },
            select: { id: true },
          }),
        ),
    },
    {
      // A device page's structured data names the business (deviceRepairsJsonLd)
      // and offers its prices in the shop's currency
      dependent: 'node',
      field: 'jsonLd',
      membership: [],
      copied: [...BUSINESS_COLUMNS, 'currency'],
      filteredByNodeType: true,
      find: async ({ prisma, tenantId, nodeTypeKeys }) =>
        ids(
          await prisma.node.findMany({
            where: {
              tenantId,
              entityId: { not: null },
              ...(nodeTypeKeys && { nodeType: { key: { in: nodeTypeKeys } } }),
            },
            select: { id: true },
          }),
        ),
    },
  ],
};
