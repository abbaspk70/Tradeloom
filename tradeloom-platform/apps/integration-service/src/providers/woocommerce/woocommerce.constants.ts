import {
  CredentialSchema,
  FieldDefinition,
  TargetTypeDefinition,
  TransformerDefinition,
} from '../base.adapter';

export const WOOCOMMERCE_PROVIDER_KEY = 'woocommerce';

export const WOOCOMMERCE_CREDENTIAL_SCHEMA: CredentialSchema = {
  fields: [
    {
      key: 'store_url',
      label: 'Store URL',
      type: 'url',
      required: true,
      placeholder: 'https://my-store.com',
      description: 'Your WooCommerce store URL (including https://)',
    },
    {
      key: 'consumer_key',
      label: 'Consumer Key',
      type: 'string',
      required: true,
      placeholder: 'ck_...',
      description: 'WooCommerce REST API consumer key',
    },
    {
      key: 'consumer_secret',
      label: 'Consumer Secret',
      type: 'password',
      required: true,
      placeholder: 'cs_...',
      description: 'WooCommerce REST API consumer secret',
    },
  ],
};

export const WOOCOMMERCE_TARGET_TYPES: TargetTypeDefinition[] = [
  {
    key: 'product',
    label: 'Product',
    description: 'WooCommerce product (simple or variable)',
    fields: [
      { key: 'name', label: 'Name', type: 'string', required: true },
      { key: 'slug', label: 'Slug', type: 'string' },
      {
        key: 'type',
        label: 'Type',
        type: 'string',
        description: 'simple, grouped, external, or variable',
      },
      {
        key: 'status',
        label: 'Status',
        type: 'string',
        description: 'draft, pending, private, or publish',
      },
      { key: 'description', label: 'Description', type: 'html' },
      { key: 'short_description', label: 'Short Description', type: 'html' },
      { key: 'sku', label: 'SKU', type: 'string' },
      {
        key: 'regular_price',
        label: 'Regular Price',
        type: 'string',
        required: true,
      },
      { key: 'sale_price', label: 'Sale Price', type: 'string' },
      { key: 'stock_quantity', label: 'Stock Quantity', type: 'number' },
      { key: 'manage_stock', label: 'Manage Stock', type: 'boolean' },
      {
        key: 'images',
        label: 'Images (JSON array)',
        type: 'json',
        description: '[{src: "url", alt: "text"}]',
      },
      {
        key: 'categories',
        label: 'Categories (JSON array)',
        type: 'json',
        description: '[{id: 1}]',
      },
      {
        key: 'tags',
        label: 'Tags (JSON array)',
        type: 'json',
        description: '[{id: 1}]',
      },
      {
        key: 'meta_data',
        label: 'Meta Data (JSON array)',
        type: 'json',
        description: '[{key: "k", value: "v"}]',
      },
    ],
  },
  {
    key: 'category',
    label: 'Category',
    description: 'WooCommerce product category',
    fields: [
      { key: 'name', label: 'Name', type: 'string', required: true },
      { key: 'slug', label: 'Slug', type: 'string' },
      { key: 'parent', label: 'Parent ID', type: 'number' },
      { key: 'description', label: 'Description', type: 'html' },
      {
        key: 'image',
        label: 'Image (JSON)',
        type: 'json',
        description: '{src: "url", alt: "text"}',
      },
      { key: 'menu_order', label: 'Menu Order', type: 'number' },
    ],
  },
  {
    key: 'tag',
    label: 'Tag',
    description: 'WooCommerce product tag',
    fields: [
      { key: 'name', label: 'Name', type: 'string', required: true },
      { key: 'slug', label: 'Slug', type: 'string' },
      { key: 'description', label: 'Description', type: 'string' },
    ],
  },
  {
    key: 'order',
    label: 'Order',
    description: 'WooCommerce order (read/update only)',
    fields: [
      { key: 'status', label: 'Status', type: 'string' },
      { key: 'customer_note', label: 'Customer Note', type: 'string' },
      { key: 'meta_data', label: 'Meta Data (JSON array)', type: 'json' },
    ],
  },
];

export const WOOCOMMERCE_TRANSFORMERS: TransformerDefinition[] = [
  { key: 'string', label: 'String', description: 'Pass value as string' },
  { key: 'html', label: 'HTML', description: 'HTML content' },
  { key: 'number', label: 'Number', description: 'Convert to number' },
  { key: 'boolean', label: 'Boolean', description: 'Convert to boolean' },
  { key: 'image', label: 'Image URL', description: 'Image URL' },
  { key: 'json', label: 'JSON', description: 'Parse or stringify JSON' },
  {
    key: 'template',
    label: 'Template',
    description: 'Handlebars-style template',
    configSchema: {
      type: 'object',
      properties: {
        template: { type: 'string' },
      },
      required: ['template'],
    },
  },
  {
    key: 'woo_image',
    label: 'WooCommerce Image Object',
    description: 'Convert URL to WooCommerce image format {src, alt}',
    configSchema: {
      type: 'object',
      properties: {
        altField: { type: 'string', description: 'Field path for alt text' },
      },
    },
  },
];
