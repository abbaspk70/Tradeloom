import type { CustomFieldType, FieldDefinition } from '@app/shared';
/**
 * Source Fields Constants
 *
 * Defines the internal fields available for each resource type
 * that can be mapped to external provider fields.
 */

// Same shape as provider fields; group drives the field picker sections
export type SourceFieldDefinition = FieldDefinition;

export interface ResourceTypeDefinition {
  key: string;
  label: string;
  description?: string;
  fields: SourceFieldDefinition[];
}

export const RESOURCE_TYPES: ResourceTypeDefinition[] = [
  {
    key: 'entity',
    label: 'Entity',
    description: 'Base entity records (locations, categories, etc.)',
    fields: [
      { key: 'id', label: 'ID', type: 'string', group: 'Basic' },
      { key: 'name', label: 'Name', type: 'string', group: 'Basic' },
      { key: 'slug', label: 'Slug', type: 'string', group: 'Basic' },
      { key: 'image', label: 'Image URL', type: 'image', group: 'Basic' },
      {
        key: 'imageAltText',
        label: 'Image Alt Text (else its name)',
        type: 'string',
        group: 'Basic',
      },
      {
        key: 'attributes',
        label: 'Attributes (all)',
        type: 'json',
        group: 'Attributes',
        description: 'Value labels per attribute key',
      },
      { key: 'position', label: 'Position', type: 'number', group: 'Basic' },
      { key: 'createdAt', label: 'Created At', type: 'date', group: 'Basic' },
      { key: 'updatedAt', label: 'Updated At', type: 'date', group: 'Basic' },

      // Entity Type fields
      {
        key: 'entityType.key',
        label: 'Entity Type Key',
        type: 'string',
        group: 'Entity Type',
      },
      {
        key: 'entityType.label',
        label: 'Entity Type Label',
        type: 'string',
        group: 'Entity Type',
      },

      // Parent linked fields
      { key: 'parent.id', label: 'Parent ID', type: 'string', group: 'Parent' },
      {
        key: 'parent.name',
        label: 'Parent Name',
        type: 'string',
        group: 'Parent',
      },
      {
        key: 'parent.slug',
        label: 'Parent Slug',
        type: 'string',
        group: 'Parent',
      },
      {
        key: 'parent.image',
        label: 'Parent Image',
        type: 'image',
        group: 'Parent',
      },
      {
        key: 'parent.entityType.key',
        label: 'Parent Entity Type Key',
        type: 'string',
        group: 'Parent',
      },
      {
        key: 'parent.entityType.label',
        label: 'Parent Entity Type Label',
        type: 'string',
        group: 'Parent',
      },

      // Children linked fields (array - typically used with collection targets)
      {
        key: 'children',
        label: 'Children (Array)',
        type: 'json',
        group: 'Children',
        description: 'Array of child entities',
      },
      {
        key: 'children[].id',
        label: 'Child IDs',
        type: 'json',
        group: 'Children',
        description: 'Array of child entity IDs',
      },
      {
        key: 'children[].name',
        label: 'Child Names',
        type: 'json',
        group: 'Children',
        description: 'Array of child entity names',
      },
      {
        key: 'children[].slug',
        label: 'Child Slugs',
        type: 'json',
        group: 'Children',
        description: 'Array of child entity slugs',
      },

      // Nodes linked fields (array - nodes related to this entity)
      {
        key: 'nodes',
        label: 'Nodes (Array)',
        type: 'json',
        group: 'Nodes',
        description: 'Array of nodes linked to this entity',
      },
      {
        key: 'nodes[].id',
        label: 'Node IDs',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node IDs',
      },
      {
        key: 'nodes[].name',
        label: 'Node Names',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node names',
      },
      {
        key: 'nodes[].slug',
        label: 'Node Slugs',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node slugs',
      },
      {
        key: 'nodes[].title',
        label: 'Node Titles',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node titles',
      },
      {
        key: 'nodes[].shortDescription',
        label: 'Node Short Descriptions',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node short descriptions',
      },
      {
        key: 'nodes[].descriptionHtml',
        label: 'Node Descriptions (HTML)',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node HTML descriptions',
      },
      {
        key: 'nodes[].image',
        label: 'Node Images',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node image URLs',
      },
      {
        key: 'nodes[].seoTitle',
        label: 'Node SEO Titles',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node SEO titles',
      },
      {
        key: 'nodes[].seoDescription',
        label: 'Node SEO Descriptions',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node SEO descriptions',
      },
      {
        key: 'nodes[].isActive',
        label: 'Node Is Active',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node active flags',
      },
      {
        key: 'nodes[].isPrimary',
        label: 'Node Is Primary',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node primary flags',
      },
      {
        key: 'nodes[].isMenuItem',
        label: 'Node Is Menu Item',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node menu item flags',
      },
      {
        key: 'nodes[].nodeType.key',
        label: 'Node Type Keys',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node type keys',
      },
      {
        key: 'nodes[].nodeType.label',
        label: 'Node Type Labels',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node type labels',
      },
      {
        key: 'nodes[].nodeGroup.name',
        label: 'Node Group Names',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node group names',
      },
      {
        key: 'nodes[].nodeGroup.iconUrl',
        label: 'Node Group Icon URLs',
        type: 'json',
        group: 'Nodes',
        description: 'Array of node group icon URLs',
      },
    ],
  },
  {
    key: 'node',
    label: 'Node',
    description: 'Content nodes with rich text and SEO',
    fields: [
      { key: 'id', label: 'ID', type: 'string', group: 'Basic' },
      { key: 'name', label: 'Name', type: 'string', group: 'Basic' },
      { key: 'slug', label: 'Slug', type: 'string', group: 'Basic' },
      { key: 'title', label: 'Title', type: 'string', group: 'Basic' },
      {
        key: 'shortDescription',
        label: 'Short Description',
        type: 'string',
        group: 'Basic',
      },
      {
        key: 'descriptionHtml',
        label: 'Description (HTML)',
        type: 'html',
        group: 'Basic',
      },
      {
        key: 'image',
        label: "Image (its own, else its entity's)",
        type: 'image',
        group: 'Basic',
      },
      {
        key: 'imageAltText',
        label: 'Image Alt Text (else what its image shows)',
        type: 'string',
        group: 'Basic',
      },
      {
        key: 'ownImage',
        label: 'Image (its own only)',
        type: 'image',
        group: 'Basic',
        description:
          "Empty when the page has no image of its own: for a store that shows the linked entity's image itself. Collections keep Image",
      },
      {
        key: 'ownImageAltText',
        label: 'Image Alt Text (its own image only)',
        type: 'string',
        group: 'Basic',
        description:
          'Its alt text, else its name; empty when the page has no image of its own',
      },
      { key: 'isActive', label: 'Is Active', type: 'boolean', group: 'Basic' },
      {
        key: 'isMenuItem',
        label: 'Is Menu Item',
        type: 'boolean',
        group: 'Basic',
      },
      {
        key: 'isPrimary',
        label: 'Is Primary',
        type: 'boolean',
        group: 'Basic',
      },
      { key: 'position', label: 'Position', type: 'number', group: 'Basic' },
      { key: 'createdAt', label: 'Created At', type: 'date', group: 'Basic' },
      { key: 'updatedAt', label: 'Updated At', type: 'date', group: 'Basic' },

      // SEO fields
      { key: 'seoTitle', label: 'SEO Title', type: 'string', group: 'SEO' },
      {
        key: 'seoDescription',
        label: 'SEO Description',
        type: 'string',
        group: 'SEO',
      },

      // Entity linked fields
      { key: 'entity.id', label: 'Entity ID', type: 'string', group: 'Entity' },
      {
        key: 'entity.name',
        label: 'Entity Name',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.slug',
        label: 'Entity Slug',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.image',
        label: 'Entity Image',
        type: 'image',
        group: 'Entity',
      },
      {
        key: 'entity.imageAltText',
        label: 'Entity Image Alt Text (else its name)',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.attributes',
        label: 'Entity Attributes (all)',
        type: 'json',
        group: 'Attributes',
        description: 'Value labels per attribute key',
      },
      {
        key: 'entity.entityType.key',
        label: 'Entity Type Key',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.entityType.label',
        label: 'Entity Type Label',
        type: 'string',
        group: 'Entity',
      },

      // NodeGroup linked fields
      {
        key: 'nodeGroup.id',
        label: 'Node Group ID',
        type: 'string',
        group: 'Node Group',
      },
      {
        key: 'nodeGroup.name',
        label: 'Node Group Name',
        type: 'string',
        group: 'Node Group',
      },
      {
        key: 'nodeGroup.iconUrl',
        label: 'Node Group Icon URL',
        type: 'image',
        group: 'Node Group',
      },

      // NodeType linked fields
      {
        key: 'nodeType.id',
        label: 'Node Type ID',
        type: 'string',
        group: 'Node Type',
      },
      {
        key: 'nodeType.key',
        label: 'Node Type Key',
        type: 'string',
        group: 'Node Type',
      },
      {
        key: 'nodeType.label',
        label: 'Node Type Label',
        type: 'string',
        group: 'Node Type',
      },
      {
        key: 'nodeType.description',
        label: 'Node Type Description',
        type: 'string',
        group: 'Node Type',
      },

      // A device's repair-price page (from the entity's active repairs)
      {
        key: 'priceFrom',
        label: 'Repairs: price from',
        type: 'number',
        group: 'Repairs',
        description: 'Lowest price of the active repairs ("från 499 kr")',
      },
      {
        key: 'repairCount',
        label: 'Repairs: count',
        type: 'number',
        group: 'Repairs',
        description: 'Number of active repairs',
      },
      {
        key: 'jsonLd',
        label: 'Repairs: structured data (JSON-LD)',
        type: 'json',
        group: 'Repairs',
        description: 'The repairs as offers, for the page head',
      },
      // The shop (Settings → Business); empty without a profile
      {
        key: 'business.name',
        label: 'Business name',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.website',
        label: 'Business website',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.email',
        label: 'Business e-mail',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.phone',
        label: 'Business phone',
        type: 'string',
        group: 'Business',
      },

      // Computed path fields
      {
        key: 'pathSlugs',
        label: 'Path Slugs',
        type: 'json',
        group: 'Path',
        description:
          'Array of slugs from root ancestor to current node (e.g. ["services", "wellness", "massage"])',
      },

      // Parent linked fields
      { key: 'parent.id', label: 'Parent ID', type: 'string', group: 'Parent' },
      {
        key: 'parent.name',
        label: 'Parent Name',
        type: 'string',
        group: 'Parent',
      },
      {
        key: 'parent.slug',
        label: 'Parent Slug',
        type: 'string',
        group: 'Parent',
      },

      // Children linked fields (array)
      {
        key: 'children',
        label: 'Children (Array)',
        type: 'json',
        group: 'Children',
        description: 'Array of child nodes',
      },
      {
        key: 'children[].id',
        label: 'Child IDs',
        type: 'json',
        group: 'Children',
        description: 'Array of child node IDs',
      },
      {
        key: 'children[].name',
        label: 'Child Names',
        type: 'json',
        group: 'Children',
        description: 'Array of child node names',
      },
      {
        key: 'children[].slug',
        label: 'Child Slugs',
        type: 'json',
        group: 'Children',
        description: 'Array of child node slugs',
      },

      // Related Nodes linked fields (array - nodes with same entityId and nodeGroupId)
      {
        key: 'relatedNodes',
        label: 'Related Nodes (Array)',
        type: 'json',
        group: 'Related Nodes',
        description:
          'Array of related nodes sharing same entity and node group',
      },
      {
        key: 'relatedNodes[].id',
        label: 'Related Node IDs',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node IDs',
      },
      {
        key: 'relatedNodes[].name',
        label: 'Related Node Names',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node names',
      },
      {
        key: 'relatedNodes[].slug',
        label: 'Related Node Slugs',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node slugs',
      },
      {
        key: 'relatedNodes[].title',
        label: 'Related Node Titles',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node titles',
      },
      {
        key: 'relatedNodes[].shortDescription',
        label: 'Related Node Short Descriptions',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node short descriptions',
      },
      {
        key: 'relatedNodes[].descriptionHtml',
        label: 'Related Node Descriptions (HTML)',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node HTML descriptions',
      },
      {
        key: 'relatedNodes[].image',
        label: 'Related Node Images',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node image URLs',
      },
      {
        key: 'relatedNodes[].isActive',
        label: 'Related Node Is Active',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node active flags',
      },
      {
        key: 'relatedNodes[].isPrimary',
        label: 'Related Node Is Primary',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node primary flags',
      },
      {
        key: 'relatedNodes[].nodeType.key',
        label: 'Related Node Type Keys',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node type keys',
      },
      {
        key: 'relatedNodes[].nodeType.label',
        label: 'Related Node Type Labels',
        type: 'json',
        group: 'Related Nodes',
        description: 'Array of related node type labels',
      },

      // Entity Services linked fields (array - services linked to the same entity as this node)
      {
        key: 'entity.services',
        label: 'Entity Services (Array)',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of services linked to the same entity as this node',
      },
      {
        key: 'entity.services[].id',
        label: 'Service IDs',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service IDs',
      },
      {
        key: 'entity.services[].name',
        label: 'Service Names',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service names',
      },
      {
        key: 'entity.services[].slug',
        label: 'Service Slugs',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service slugs',
      },
      {
        key: 'entity.services[].sku',
        label: 'Service SKUs',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service SKUs',
      },
      {
        key: 'entity.services[].price',
        label: 'Service Prices',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service prices',
      },
      {
        key: 'entity.services[].priceIsFrom',
        label: 'Service Prices are "from"',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of true/false: each price is a starting price',
      },
      {
        key: 'entity.services[].currency',
        label: 'Service Currencies',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service currency codes',
      },
      {
        key: 'entity.services[].variantKey',
        label: 'Service Variant Keys',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service variant keys',
      },
      {
        key: 'entity.services[].image',
        label: 'Service Images',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service image URLs',
      },
      {
        key: 'entity.services[].isActive',
        label: 'Service Is Active',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service active flags',
      },
      {
        key: 'entity.services[].serviceTemplate.id',
        label: 'Service Template IDs',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service template IDs',
      },
      {
        key: 'entity.services[].serviceTemplate.key',
        label: 'Service Template Keys',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service template keys',
      },
      {
        key: 'entity.services[].serviceTemplate.name',
        label: 'Service Template Names',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of service template names',
      },
      {
        key: 'entity.services[].entityVariant.id',
        label: 'Service Entity Variant IDs',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of entity variant IDs for services',
      },
      {
        key: 'entity.services[].entityVariant.name',
        label: 'Service Entity Variant Names',
        type: 'json',
        group: 'Entity Services',
        description: 'Array of entity variant names for services',
      },
    ],
  },
  {
    key: 'service',
    label: 'Service',
    description: 'Services with pricing and variants',
    fields: [
      // Service direct fields
      { key: 'id', label: 'ID', type: 'string', group: 'Basic' },
      { key: 'name', label: 'Name', type: 'string', group: 'Basic' },
      { key: 'slug', label: 'Slug', type: 'string', group: 'Basic' },
      { key: 'sku', label: 'SKU', type: 'string', group: 'Basic' },
      {
        key: 'variantKey',
        label: 'Variant Key',
        type: 'string',
        group: 'Basic',
      },
      {
        key: 'variantLabel',
        label: 'Variant Label',
        type: 'string',
        group: 'Basic',
        description:
          'Resolved label from serviceTemplate.variantSchema.options[variantKey]',
      },
      {
        key: 'price',
        label: 'Price',
        type: 'number',
        group: 'Basic',
        description: 'The current price: the campaign price while one runs',
      },
      {
        key: 'priceIsFrom',
        label: 'Price is "from"',
        type: 'boolean',
        group: 'Basic',
        description:
          'The price is a starting price: show "från" before it ({price} and {price_from} already do)',
      },
      {
        key: 'priceFrom',
        label: 'Price from (its type, all options)',
        type: 'number',
        group: 'Basic',
        description:
          'Lowest current price of this service type for the entity, e.g. the cheapest part type',
      },
      {
        key: 'priceTo',
        label: 'Price to (its type, all options)',
        type: 'number',
        group: 'Basic',
        description:
          'Highest current price of this service type for the entity, e.g. the dearest part type',
      },
      { key: 'currency', label: 'Currency', type: 'string', group: 'Basic' },
      {
        key: 'regularPrice',
        label: 'Regular price (during a campaign)',
        type: 'number',
        group: 'Campaign',
        description: 'The normal price while a campaign runs, else empty',
      },
      {
        key: 'campaignEndsAt',
        label: 'Campaign ends',
        type: 'date',
        group: 'Campaign',
        description: 'While a campaign with an end runs, else empty',
      },
      {
        key: 'seoTitle',
        label: 'SEO Title',
        type: 'string',
        group: 'Texts',
        description:
          "The repair's own, else the template's SEO title filled in",
      },
      {
        key: 'seoDescription',
        label: 'SEO Description',
        type: 'string',
        group: 'Texts',
        description:
          "The repair's own, else the template's SEO description filled in",
      },
      {
        key: 'descriptionHtml',
        label: 'Description (filled in)',
        type: 'html',
        group: 'Texts',
        description:
          "The repair's own description, else the template's, with placeholders filled",
      },
      {
        key: 'partDescription',
        label: 'Part type description',
        type: 'string',
        group: 'Texts',
        description: 'What the part type means, placeholders filled',
      },
      {
        key: 'faq',
        label: 'FAQ',
        type: 'json',
        group: 'Texts',
        description:
          "The repair type's questions and answers, placeholders filled",
      },
      {
        key: 'jsonLd',
        label: 'Structured data (JSON-LD)',
        type: 'json',
        group: 'Texts',
        description: 'Service, offer and FAQ for the page head',
      },
      // The shop (Settings → Business); empty without a profile
      {
        key: 'business.name',
        label: 'Business name',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.website',
        label: 'Business website',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.email',
        label: 'Business e-mail',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.phone',
        label: 'Business phone',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'bookingUrl',
        label: 'Booking link',
        type: 'string',
        group: 'Business',
        description: "The profile's booking link, opening on this service",
      },
      {
        key: 'image',
        label: "Image (its entity's)",
        type: 'image',
        group: 'Basic',
      },
      { key: 'isActive', label: 'Is Active', type: 'boolean', group: 'Basic' },
      { key: 'createdAt', label: 'Created At', type: 'date', group: 'Basic' },
      { key: 'updatedAt', label: 'Updated At', type: 'date', group: 'Basic' },

      // Repair page details, resolved (repairDetails in @app/shared)
      {
        key: 'warrantyMonths',
        label: 'Warranty (months)',
        type: 'number',
        group: 'Repair details',
        description: 'From the part type, else the service template',
      },
      {
        key: 'warrantyLabel',
        label: 'Warranty text',
        type: 'string',
        group: 'Repair details',
        description: 'e.g. "12 månaders garanti"; empty without a warranty',
      },
      {
        key: 'durationMinutes',
        label: 'Repair time (minutes)',
        type: 'number',
        group: 'Repair details',
        description:
          'From the service, else the part type, else the service template',
      },
      {
        key: 'durationMaxMinutes',
        label: 'Repair time, upper end (minutes)',
        type: 'number',
        group: 'Repair details',
        description:
          'The upper end of a range ("30–60 min"), from the same level as the repair time; empty for a single time',
      },
      {
        key: 'durationLabel',
        label: 'Repair time text',
        type: 'string',
        group: 'Repair details',
        description: 'e.g. "30 min", "30–60 min", "2 timmar", "1–2 dagar"',
      },
      {
        key: 'availability',
        label: 'Part availability',
        type: 'string',
        group: 'Repair details',
        description: 'in_stock, order or unavailable',
      },
      {
        key: 'availabilityLabel',
        label: 'Part availability text',
        type: 'string',
        group: 'Repair details',
        description: 'e.g. "I lager", "Beställs, 3 dagar"',
      },
      {
        key: 'leadTimeDays',
        label: 'Part lead time (days)',
        type: 'number',
        group: 'Repair details',
        description: 'Only while the part is ordered on demand',
      },
      {
        key: 'customFields',
        label: 'Custom fields (all)',
        type: 'json',
        group: 'Custom fields',
        description: "Values by key: the repair's own over its template's",
      },

      // Entity linked fields
      { key: 'entity.id', label: 'Entity ID', type: 'string', group: 'Entity' },
      {
        key: 'entity.name',
        label: 'Entity Name',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.slug',
        label: 'Entity Slug',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.image',
        label: 'Entity Image',
        type: 'image',
        group: 'Entity',
      },
      {
        key: 'entity.imageAltText',
        label: 'Entity Image Alt Text (else its name)',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.attributes',
        label: 'Entity Attributes (all)',
        type: 'json',
        group: 'Attributes',
        description: 'Value labels per attribute key',
      },
      {
        key: 'entity.position',
        label: 'Entity Position',
        type: 'number',
        group: 'Entity',
      },
      {
        key: 'entity.entityType.key',
        label: 'Entity Type Key',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.entityType.label',
        label: 'Entity Type Label',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.parent.name',
        label: 'Entity Parent Name',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.parent.slug',
        label: 'Entity Parent Slug',
        type: 'string',
        group: 'Entity',
      },
      {
        key: 'entity.parent.image',
        label: 'Entity Parent Image',
        type: 'image',
        group: 'Entity',
      },

      // EntityVariant linked fields
      {
        key: 'entityVariant.id',
        label: 'Entity Variant ID',
        type: 'string',
        group: 'Entity Variant',
      },
      {
        key: 'entityVariant.name',
        label: 'Entity Variant Name',
        type: 'string',
        group: 'Entity Variant',
      },
      {
        key: 'entityVariant.slug',
        label: 'Entity Variant Slug',
        type: 'string',
        group: 'Entity Variant',
      },

      // ServiceTemplate linked fields
      {
        key: 'serviceTemplate.id',
        label: 'Template ID',
        type: 'string',
        group: 'Template',
      },
      {
        key: 'serviceTemplate.key',
        label: 'Template Key',
        type: 'string',
        group: 'Template',
      },
      {
        key: 'serviceTemplate.name',
        label: 'Template Name',
        type: 'string',
        group: 'Template',
      },
      {
        key: 'serviceTemplate.slug',
        label: 'Template Slug',
        type: 'string',
        group: 'Template',
      },
      {
        key: 'serviceTemplate.hasVariants',
        label: 'Template Has Variants',
        type: 'boolean',
        group: 'Template',
      },
      {
        key: 'serviceTemplate.description',
        label: 'Template Description (JSON)',
        type: 'json',
        group: 'Template',
        description:
          'Full description object with html_template and placeholders',
      },
      {
        key: 'serviceTemplate.description.html_template',
        label: 'Template Description (HTML)',
        type: 'html',
        group: 'Template',
        description: 'HTML content from the description template',
      },
      {
        key: 'serviceTemplate.variantSchema',
        label: 'Template Variant Schema',
        type: 'json',
        group: 'Template',
      },
      {
        key: 'serviceTemplate.iconUrl',
        label: 'Template Icon',
        type: 'image',
        group: 'Template',
        description: 'Icon URL of the service type',
      },
      {
        key: 'serviceTemplate.customFields',
        label: 'Template Custom Fields',
        type: 'json',
        group: 'Template',
      },

      // Related services (same entity + same entityVariant, excluding current)
      {
        key: 'relatedServices',
        label: 'Related Services (Array)',
        type: 'json',
        group: 'Related Services',
        description:
          'Array of services with the same entity and entity variant',
      },
      {
        key: 'relatedServices[].id',
        label: 'Related Service IDs',
        type: 'json',
        group: 'Related Services',
        description: 'Array of related service IDs',
      },
      {
        key: 'relatedServices[].name',
        label: 'Related Service Names',
        type: 'json',
        group: 'Related Services',
        description: 'Array of related service names',
      },
      {
        key: 'relatedServices[].slug',
        label: 'Related Service Slugs',
        type: 'json',
        group: 'Related Services',
        description: 'Array of related service slugs',
      },
      {
        key: 'relatedServices[].sku',
        label: 'Related Service SKUs',
        type: 'json',
        group: 'Related Services',
        description: 'Array of related service SKUs',
      },
      {
        key: 'relatedServices[].price',
        label: 'Related Service Prices',
        type: 'json',
        group: 'Related Services',
        description: 'Array of related service prices',
      },
      {
        key: 'relatedServices[].priceIsFrom',
        label: 'Related Service Prices are "from"',
        type: 'json',
        group: 'Related Services',
        description: 'Array of true/false: each price is a starting price',
      },
      {
        key: 'relatedServices[].serviceTemplate.name',
        label: 'Related Service Template Names',
        type: 'json',
        group: 'Related Services',
        description: 'Array of related service template names',
      },

      // Dynamic variant option lookup - uses variantKey to get option from variantSchema
      {
        key: 'serviceTemplate.variantSchema.options[variantKey]',
        label: 'Variant Option (by variantKey)',
        type: 'json',
        group: 'Template',
        description:
          'Dynamically looks up the variant option using service.variantKey',
      },
      {
        key: 'serviceTemplate.variantSchema.options[variantKey].label',
        label: 'Variant Option Label',
        type: 'string',
        group: 'Template',
        description: 'Label of the variant option matching service.variantKey',
      },
    ],
  },
  {
    key: 'location',
    label: 'Location',
    description: 'The shop’s locations (Settings → Locations)',
    fields: [
      { key: 'id', label: 'ID', type: 'string', group: 'Basic' },
      { key: 'name', label: 'Name', type: 'string', group: 'Basic' },
      { key: 'slug', label: 'Slug', type: 'string', group: 'Basic' },
      { key: 'isActive', label: 'Is Active', type: 'boolean', group: 'Basic' },
      { key: 'position', label: 'Position', type: 'number', group: 'Basic' },
      { key: 'createdAt', label: 'Created At', type: 'date', group: 'Basic' },
      { key: 'updatedAt', label: 'Updated At', type: 'date', group: 'Basic' },
      { key: 'street', label: 'Street', type: 'string', group: 'Address' },
      { key: 'district', label: 'District', type: 'string', group: 'Address' },
      {
        key: 'postalCode',
        label: 'Postal code',
        type: 'string',
        group: 'Address',
      },
      { key: 'city', label: 'City', type: 'string', group: 'Address' },
      {
        key: 'country',
        label: 'Country code',
        type: 'string',
        group: 'Address',
        description: 'ISO 3166-1 alpha-2, e.g. SE',
      },
      { key: 'latitude', label: 'Latitude', type: 'number', group: 'Address' },
      {
        key: 'longitude',
        label: 'Longitude',
        type: 'number',
        group: 'Address',
      },
      {
        key: 'phone',
        label: 'Phone',
        type: 'string',
        group: 'Contact',
        description: "The location's own, else the business profile's",
      },
      {
        key: 'email',
        label: 'E-mail',
        type: 'string',
        group: 'Contact',
        description: "The location's own, else the business profile's",
      },
      {
        key: 'openingHoursLabel',
        label: 'Opening hours (text)',
        type: 'string',
        group: 'Opening hours',
        description:
          'One line per run of days: "Måndag – Fredag: 10:00 – 18:00"',
      },
      {
        key: 'openingHours',
        label: 'Opening hours (JSON)',
        type: 'json',
        group: 'Opening hours',
        description: 'Per weekday, the periods it is open',
      },
      {
        key: 'jsonLd',
        label: 'Structured data (JSON-LD)',
        type: 'json',
        group: 'Opening hours',
        description: 'LocalBusiness with address and hours, for the page head',
      },
      {
        key: 'business.name',
        label: 'Business name',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.website',
        label: 'Business website',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.email',
        label: 'Business e-mail',
        type: 'string',
        group: 'Business',
      },
      {
        key: 'business.phone',
        label: 'Business phone',
        type: 'string',
        group: 'Business',
      },
    ],
  },
  {
    key: 'trade_in',
    label: 'Trade-in',
    description:
      'One entry per device with a trade-in base price (Trade-in screen)',
    fields: [
      {
        key: 'id',
        label: 'ID (the device’s entity id)',
        type: 'string',
        group: 'Basic',
      },
      { key: 'name', label: 'Device name', type: 'string', group: 'Basic' },
      {
        key: 'slug',
        label: 'Device slug',
        type: 'string',
        group: 'Basic',
        description: 'Use as the handle: one entry per device',
      },
      {
        key: 'maxPrice',
        label: 'Highest base price',
        type: 'number',
        group: 'Trade-in',
        description: 'The highest of the device’s base prices ("up to ...")',
      },
      {
        key: 'tradeIn',
        label: 'Trade-in data (all)',
        type: 'json',
        group: 'Trade-in',
        description:
          'What the picker asks: rounding step, colours, storage sizes with base prices, questions with this device’s percentages',
      },
      {
        key: 'description',
        label: 'Page description (HTML)',
        type: 'string',
        group: 'Page',
        description:
          'The device’s own text, else the description template (Trade-in → Pages), placeholders filled',
      },
      {
        key: 'seoTitle',
        label: 'SEO title',
        type: 'string',
        group: 'Page',
        description: 'The device’s own, else the template, placeholders filled',
      },
      {
        key: 'seoDescription',
        label: 'SEO description',
        type: 'string',
        group: 'Page',
        description: 'The device’s own, else the template, placeholders filled',
      },
      {
        key: 'faq',
        label: 'FAQ',
        type: 'json',
        group: 'Page',
        description:
          'The shared questions and answers (Trade-in → Pages), placeholders filled: [{ question, answer }]',
      },
      {
        key: 'entity.id',
        label: 'Device (reference)',
        type: 'string',
        group: 'Device',
        description: 'The device’s own entry (resource type entity)',
      },
      {
        key: 'entity.name',
        label: 'Device name',
        type: 'string',
        group: 'Device',
      },
      {
        key: 'entity.slug',
        label: 'Device slug',
        type: 'string',
        group: 'Device',
      },
    ],
  },
];

export function getResourceType(
  key: string,
): ResourceTypeDefinition | undefined {
  return RESOURCE_TYPES.find((rt) => rt.key === key);
}

export function getSourceFields(
  resourceTypeKey: string,
): SourceFieldDefinition[] {
  const resourceType = getResourceType(resourceTypeKey);
  return resourceType?.fields || [];
}

/**
 * One source field per entity attribute the tenant defined: its value labels, as a
 * list (a `string` mapping joins them with commas). Entities send their own;
 * nodes and services send their entity's.
 */
const CUSTOM_FIELD_SOURCE_TYPES: Record<
  CustomFieldType,
  SourceFieldDefinition['type']
> = {
  text: 'string',
  number: 'number',
  boolean: 'boolean',
  textList: 'json',
};

/**
 * One source field per custom field the tenant defined, on services: the repair's
 * resolved value (its own over its template's).
 */
export function customFieldSourceFields(
  resourceTypeKey: string,
  fields: { key: string; label: string; type: CustomFieldType }[],
): SourceFieldDefinition[] {
  if (resourceTypeKey !== 'service') return [];
  return fields.map((field) => ({
    key: `customFields.${field.key}`,
    label: field.label,
    type: CUSTOM_FIELD_SOURCE_TYPES[field.type],
    group: 'Custom fields',
    description:
      field.type === 'textList'
        ? `The ${field.key} custom field (list)`
        : `The ${field.key} custom field`,
  }));
}

export function attributeSourceFields(
  resourceTypeKey: string,
  attributes: { key: string; name: string }[],
): SourceFieldDefinition[] {
  // A location has no entity; a trade-in entry sends its asked attributes in tradeIn
  if (resourceTypeKey === 'location' || resourceTypeKey === 'trade_in')
    return [];
  const prefix =
    resourceTypeKey === 'entity' ? 'attributes' : 'entity.attributes';
  return attributes.map((attribute) => ({
    key: `${prefix}.${attribute.key}`,
    label: attribute.name,
    type: 'json',
    group: 'Attributes',
    description: `Values of the ${attribute.key} attribute (list)`,
  }));
}

/**
 * One source field per node type the tenant defined, on nodes and services: the
 * ids of the entity's active pages of that type (other groups too, never the node
 * itself), for a reference list such as a repair page's product collections.
 */
export function entityPageSourceFields(
  resourceTypeKey: string,
  nodeTypes: { key: string; label: string }[],
): SourceFieldDefinition[] {
  if (resourceTypeKey !== 'node' && resourceTypeKey !== 'service') return [];
  return nodeTypes.map((nodeType) => ({
    key: `entityPages.${nodeType.key}[].id`,
    label: `Pages: ${nodeType.label}`,
    type: 'json',
    group: 'Entity pages',
    description: `IDs of the entity's active ${nodeType.label} pages, in node group order`,
  }));
}
