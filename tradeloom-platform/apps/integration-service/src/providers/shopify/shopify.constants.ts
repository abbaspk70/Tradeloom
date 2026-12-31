import { BRAND_NAME } from '@tradeloom/brand';
import {
  CredentialSchema,
  TargetTypeDefinition,
  TransformerDefinition,
} from '../base.adapter';

export const SHOPIFY_PROVIDER_KEY = 'shopify';

export const SHOPIFY_CREDENTIAL_SCHEMA: CredentialSchema = {
  fields: [
    {
      key: 'shop_domain',
      label: 'Shop Domain',
      type: 'string',
      required: true,
      placeholder: 'my-store.myshopify.com',
      description: 'Your Shopify store domain (without https://)',
    },
    {
      key: 'access_token',
      label: 'Access Token',
      type: 'password',
      required: false,
      placeholder: 'shpat_...',
      description:
        'Admin API access token of a custom app made in the store admin. Leave empty for an app from the Dev Dashboard and fill in its client ID and secret instead.',
    },
    {
      key: 'client_id',
      label: 'Client ID',
      type: 'string',
      required: false,
      description: `Dev Dashboard app: Settings → Client credentials. ${BRAND_NAME} fetches the app's 24-hour access token itself and renews it.`,
    },
    {
      key: 'client_secret',
      label: 'Client Secret',
      type: 'password',
      required: false,
      placeholder: 'shpss_...',
      description:
        'Dev Dashboard app: the client secret (not an access token).',
    },
    {
      key: 'app_proxy_secret',
      label: 'App Proxy Secret',
      type: 'password',
      required: false,
      placeholder: 'shpss_...',
      description: `Client secret of the Dev Dashboard app whose app proxy sends storefront requests (e.g. trade-in) to ${BRAND_NAME}. Leave empty when it is the same app as above: its client secret is used.`,
    },
  ],
};

export const SHOPIFY_TARGET_TYPES: TargetTypeDefinition[] = [
  {
    key: 'product',
    label: 'Product',
    description: 'Shopify product with variants',
    hasMetafields: true,
    fields: [
      { key: 'title', label: 'Title', type: 'string', required: true },
      { key: 'body_html', label: 'Description (HTML)', type: 'html' },
      { key: 'vendor', label: 'Vendor', type: 'string' },
      { key: 'product_type', label: 'Product Type', type: 'string' },
      { key: 'handle', label: 'Handle (URL slug)', type: 'string' },
      {
        key: 'tags',
        label: 'Tags',
        type: 'string',
        description: 'Comma-separated tags',
      },
      {
        key: 'status',
        label: 'Status',
        type: 'string',
        description: 'active, draft, or archived',
      },
      { key: 'images[0].src', label: 'Primary Image URL', type: 'image' },
      { key: 'images[0].alt', label: 'Primary Image Alt Text', type: 'string' },
      {
        key: 'variants[0].price',
        label: 'Price',
        type: 'number',
        required: true,
      },
      { key: 'variants[0].sku', label: 'SKU', type: 'string' },
      {
        key: 'variants[0].compare_at_price',
        label: 'Compare at Price',
        type: 'number',
      },
      {
        key: 'variants[0].inventory_quantity',
        label: 'Inventory Quantity',
        type: 'number',
      },
      // Dynamic metafields will be added when fetching with connection
    ],
  },
  {
    key: 'collection',
    label: 'Collection',
    description: 'Shopify custom collection',
    hasMetafields: true,
    fields: [
      { key: 'title', label: 'Title', type: 'string', required: true },
      { key: 'descriptionHtml', label: 'Description (HTML)', type: 'html' },
      { key: 'handle', label: 'Handle (URL slug)', type: 'string' },
      { key: 'image', label: 'Image URL', type: 'image' },
      { key: 'imageAlt', label: 'Image Alt Text', type: 'string' },
      // No templateSuffix: a collection's template comes from its type's sync target config
      { key: 'seoTitle', label: 'SEO Title', type: 'string' },
      { key: 'seoDescription', label: 'SEO Description', type: 'string' },
      // Dynamic metafields will be added when fetching with connection
    ],
  },
  {
    key: 'page',
    label: 'Page',
    description: 'Shopify page (about, contact, etc.)',
    fields: [
      { key: 'title', label: 'Title', type: 'string', required: true },
      {
        key: 'body_html',
        label: 'Content (HTML)',
        type: 'html',
        required: true,
      },
      { key: 'handle', label: 'Handle (URL slug)', type: 'string' },
      { key: 'author', label: 'Author', type: 'string' },
      { key: 'published', label: 'Published', type: 'boolean' },
      { key: 'metafields', label: 'Metafields (JSON)', type: 'json' },
    ],
  },
  {
    key: 'metaobject',
    label: 'Metaobject',
    description: 'Custom structured content type defined by store admin',
    isDynamic: true,
    subtypeLabel: 'Metaobject Type',
    fields: [
      // Base fields always present - dynamic fields from the metaobject definition will be added
      {
        key: 'handle',
        label: 'Handle',
        type: 'string',
        description: 'Unique identifier for this metaobject entry',
      },
    ],
  },
];

export const SHOPIFY_TRANSFORMERS: TransformerDefinition[] = [
  { key: 'string', label: 'String', description: 'Pass value as string' },
  { key: 'html', label: 'HTML', description: 'HTML content, sanitized' },
  {
    key: 'richtext',
    label: 'Rich Text (Metaobject)',
    description:
      'Convert HTML to Shopify rich_text_field JSON format for metaobject fields',
  },
  { key: 'number', label: 'Number', description: 'Convert to number' },
  { key: 'boolean', label: 'Boolean', description: 'Convert to boolean' },
  { key: 'image', label: 'Image URL', description: 'Image URL validation' },
  {
    key: 'shopify_image_gid',
    label: 'Shopify Image GID',
    description:
      'Upload image from URL to Shopify and return its GID (for metaobject file_reference fields). Images are uploaded once and cached.',
  },
  {
    key: 'shopify_reference_gid',
    label: 'Shopify Reference GID',
    description:
      'Look up and return the Shopify GID of a synced resource (for maintaining relationships like parent/children). Requires resourceType and targetType in config.',
    configSchema: {
      type: 'object',
      properties: {
        resourceType: {
          type: 'string',
          enum: ['entity', 'node', 'service', 'location'],
          description:
            'Type of resource being referenced (entity, node, service, location)',
        },
        targetType: {
          type: 'string',
          enum: ['metaobject', 'collection', 'product'],
          description:
            'Target type in Shopify (metaobject, collection, product)',
        },
      },
      required: ['resourceType', 'targetType'],
    },
  },
  { key: 'json', label: 'JSON', description: 'Parse or stringify JSON' },
  {
    key: 'template',
    label: 'Template',
    description: 'Handlebars-style template with field interpolation',
    configSchema: {
      type: 'object',
      properties: {
        template: {
          type: 'string',
          description: 'Template string with {{field}} placeholders',
        },
      },
      required: ['template'],
    },
  },
  {
    key: 'price',
    label: 'Price',
    description: 'Format as Shopify price (2 decimal places)',
    configSchema: {
      type: 'object',
      properties: {
        multiplier: {
          type: 'number',
          description: 'Multiply by this value (e.g., 100 for cents)',
        },
      },
    },
  },
  {
    key: 'money',
    label: 'Money',
    description:
      'A price with the shop currency, for Shopify money fields ({"amount":"649.00","currency_code":"SEK"}). An empty price clears the field.',
  },
  {
    key: 'multi_line_text',
    label: 'Multi-Line Text',
    description:
      'Convert to multi_line_text_field format for Shopify metaobject fields. Preserves line breaks and strips HTML tags.',
  },
];
