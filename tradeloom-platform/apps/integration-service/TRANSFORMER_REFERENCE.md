# Shopify Transformer Reference

Quick reference for configuring field mappings in the Integration Service.

## Available Transformers

### Basic Transformers

#### `string`
Pass value as string.
```json
{
  "internalField": "name",
  "externalField": "title",
  "transformer": "string",
  "enabled": true
}
```

#### `number`
Convert to number.
```json
{
  "internalField": "position",
  "externalField": "sort_order",
  "transformer": "number",
  "enabled": true
}
```

#### `boolean`
Convert to boolean.
```json
{
  "internalField": "isActive",
  "externalField": "published",
  "transformer": "boolean",
  "enabled": true
}
```

#### `html`
HTML content (basic validation).
```json
{
  "internalField": "descriptionHtml",
  "externalField": "description_html",
  "transformer": "html",
  "enabled": true
}
```

#### `richtext`
Convert HTML to Shopify rich_text_field JSON format (for metaobject fields).
```json
{
  "internalField": "descriptionHtml",
  "externalField": "description",
  "transformer": "richtext",
  "enabled": true
}
```

#### `json`
Parse or stringify JSON.
```json
{
  "internalField": "metadata",
  "externalField": "custom_data",
  "transformer": "json",
  "enabled": true
}
```

### Advanced Transformers

#### `price`
Format as Shopify price with 2 decimal places. Optionally multiply (e.g., convert cents).
```json
{
  "internalField": "price",
  "externalField": "product_price",
  "transformer": "price",
  "config": {
    "multiplier": 1
  },
  "enabled": true
}
```

#### `template`
Handlebars-style template with field interpolation.
```json
{
  "internalField": "",
  "externalField": "custom_title",
  "transformer": "template",
  "config": {
    "template": "{{name}} - {{entityType.label}}"
  },
  "enabled": true
}
```

### Asset & Reference Transformers

#### `image`
Image URL validation.
```json
{
  "internalField": "image",
  "externalField": "image_url",
  "transformer": "image",
  "enabled": true
}
```

#### `shopify_image_gid` ⚡ Async
Upload image from URL to Shopify and return its GID (for metaobject file_reference fields).
Images are uploaded once and cached to avoid duplicates.

**Single image:**
```json
{
  "internalField": "image",
  "externalField": "hero_image",
  "transformer": "shopify_image_gid",
  "enabled": true
}
```

**Notes:**
- Uses SHA-256 hash of URL for deduplication
- Extracts filename from URL or uses field name
- Stores in SyncResource table to avoid re-uploads
- Subject to rate limiting

#### `shopify_reference_gid` ⚡ Async
Look up and return the Shopify GID of a synced resource (for maintaining relationships).

**Required config:**
- `resourceType`: Type of source resource (`entity`, `node`, `service`, `category`)
- `targetType`: Target type in Shopify (`metaobject`, `collection`, `product`)

**Single reference (parent):**
```json
{
  "internalField": "parent.id",
  "externalField": "parent_ref",
  "transformer": "shopify_reference_gid",
  "config": {
    "resourceType": "entity",
    "targetType": "metaobject"
  },
  "enabled": true
}
```

**Multiple references (children):**
```json
{
  "internalField": "children[].id",
  "externalField": "children_refs",
  "transformer": "shopify_reference_gid",
  "config": {
    "resourceType": "entity",
    "targetType": "metaobject"
  },
  "enabled": true
}
```

**Node references:**
```json
{
  "internalField": "nodes[].id",
  "externalField": "linked_nodes",
  "transformer": "shopify_reference_gid",
  "config": {
    "resourceType": "node",
    "targetType": "metaobject"
  },
  "enabled": true
}
```

**Notes:**
- Returns empty string if referenced resource hasn't been synced yet
- For arrays, returns partial results if some references are missing
- Error messages indicate which resources couldn't be found

## Source Field Patterns

### Direct Fields
```
"name"           → Entity/node/service name
"slug"           → URL slug
"image"          → Image URL
"metadata"       → JSON metadata
```

### Nested Object Fields
```
"parent.id"              → Parent entity/node ID
"parent.name"            → Parent name
"entityType.key"         → Entity type key
"entity.parent.slug"     → Service's entity's parent slug
```

### Array Fields
```
"children[].id"          → Array of child IDs
"children[].name"        → Array of child names
"nodes[].id"             → Array of linked node IDs
"nodes[].slug"           → Array of node slugs
```

## Common Patterns

### Product-like Metaobject
```json
[
  {
    "internalField": "name",
    "externalField": "name",
    "transformer": "string",
    "enabled": true
  },
  {
    "internalField": "descriptionHtml",
    "externalField": "description",
    "transformer": "richtext",
    "enabled": true
  },
  {
    "internalField": "image",
    "externalField": "image",
    "transformer": "shopify_image_gid",
    "enabled": true
  },
  {
    "internalField": "parent.id",
    "externalField": "category",
    "transformer": "shopify_reference_gid",
    "config": {
      "resourceType": "entity",
      "targetType": "metaobject"
    },
    "enabled": true
  },
  {
    "internalField": "children[].id",
    "externalField": "variants",
    "transformer": "shopify_reference_gid",
    "config": {
      "resourceType": "entity",
      "targetType": "metaobject"
    },
    "enabled": true
  }
]
```

### Category-like Metaobject
```json
[
  {
    "internalField": "name",
    "externalField": "name",
    "transformer": "string",
    "enabled": true
  },
  {
    "internalField": "entityType.key",
    "externalField": "type",
    "transformer": "string",
    "enabled": true
  },
  {
    "internalField": "image",
    "externalField": "image",
    "transformer": "shopify_image_gid",
    "enabled": true
  },
  {
    "internalField": "nodes[].id",
    "externalField": "linked_content",
    "transformer": "shopify_reference_gid",
    "config": {
      "resourceType": "node",
      "targetType": "metaobject"
    },
    "enabled": true
  },
  {
    "internalField": "parent.slug",
    "externalField": "parent_slug",
    "transformer": "string",
    "enabled": true
  },
  {
    "internalField": "children[].slug",
    "externalField": "child_slugs",
    "transformer": "string",
    "enabled": true
  }
]
```

## Troubleshooting

### Image not uploading
- Check image URL is valid and accessible
- Verify Shopify credentials have file upload permissions
- Check rate limiting settings in .env

### Reference GIDs returning empty
- Ensure referenced resource has been synced first
- Check SyncResource table for the referenced resource
- Verify `resourceType` and `targetType` in config match the actual resource

### Array fields not working
- Use `[]` syntax: `children[].id`, not `children.id`
- Arrays are automatically iterated by the transformer

### Rate limit errors
- Reduce `SYNC_WORKER_CONCURRENCY` (default: 2)
- Increase `SHOPIFY_RATE_LIMIT_MAX_TOKENS` (default: 10)
- Adjust `SHOPIFY_RATE_LIMIT_REFILL_RATE` (default: 2 tokens/sec)
