# Shopify GID Transformers - Complete Guide

## Overview

This guide explains the two async transformers that enable advanced Shopify integration:
- `shopify_image_gid`: Upload images and get Shopify file GIDs
- `shopify_reference_gid`: Reference synced resources by their Shopify GIDs

These transformers enable you to:
✅ Upload images once and reuse them (cached by URL hash)
✅ Maintain relationships between entities (parent/children)
✅ Reference synced resources in metaobject fields
✅ Create complex hierarchical structures in Shopify

## 1. Image GID Transformer (`shopify_image_gid`)

### Purpose
Converts image URLs to Shopify file GIDs for use in metaobject `file_reference` fields.

### Features
- **Automatic Upload**: Fetches image from URL and uploads to Shopify
- **Deduplication**: Images are uploaded once and cached (SHA-256 hash of URL)
- **Meaningful Filenames**: Extracts filename from URL or uses field name
- **Rate Limited**: Respects Shopify API limits with token bucket algorithm

### Configuration
```json
{
  "internalField": "image",
  "externalField": "hero_image",
  "transformer": "shopify_image_gid",
  "enabled": true
}
```

**No config required** - works out of the box!

### How It Works
1. Checks if image URL already uploaded (via SyncResource table)
2. If not, uploads image to Shopify using staged upload flow
3. Stores GID in SyncResource for future reuse
4. Returns Shopify GID: `gid://shopify/MediaImage/123456789`

### Example
**Input:**
```json
{
  "image": "https://example.com/product-hero.jpg"
}
```

**Output:**
```json
{
  "hero_image": "gid://shopify/MediaImage/69952849084760"
}
```

## 2. Reference GID Transformer (`shopify_reference_gid`)

### Purpose
Converts internal resource IDs to Shopify GIDs for maintaining relationships between synced resources.

### Features
- **Single References**: Parent entities, related resources
- **Array References**: Children, nodes, collections of resources
- **Graceful Degradation**: Returns partial results if some refs missing
- **Type Safety**: Validates resourceType and targetType

### Configuration
**Required config fields:**
- `resourceType`: Source resource type (`entity`, `node`, `service`, `category`)
- `targetType`: Shopify target type (`metaobject`, `collection`, `product`)

#### Single Reference (Parent)
```json
{
  "internalField": "parent.id",
  "externalField": "parent_category",
  "transformer": "shopify_reference_gid",
  "config": {
    "resourceType": "entity",
    "targetType": "metaobject"
  },
  "enabled": true
}
```

#### Multiple References (Children)
```json
{
  "internalField": "children[].id",
  "externalField": "sub_categories",
  "transformer": "shopify_reference_gid",
  "config": {
    "resourceType": "entity",
    "targetType": "metaobject"
  },
  "enabled": true
}
```

#### Node References
```json
{
  "internalField": "nodes[].id",
  "externalField": "linked_content",
  "transformer": "shopify_reference_gid",
  "config": {
    "resourceType": "node",
    "targetType": "metaobject"
  },
  "enabled": true
}
```

### How It Works
1. Extracts resource ID(s) from source data
2. Looks up each ID in SyncResource table
3. Retrieves Shopify GID(s) for synced resources
4. Returns GID or array of GIDs

### Example - Single Reference
**Input:**
```json
{
  "parent": {
    "id": "abc-123"
  }
}
```

**Output:**
```json
{
  "parent_category": "gid://shopify/Metaobject/482942910808"
}
```

### Example - Array References
**Input:**
```json
{
  "children": [
    {"id": "child-1", "name": "iPhone"},
    {"id": "child-2", "name": "iPad"},
    {"id": "child-3", "name": "Apple Watch"}
  ]
}
```

**Output:**
```json
{
  "sub_categories": [
    "gid://shopify/Metaobject/482942943576",
    "gid://shopify/Metaobject/482943402328",
    "gid://shopify/Metaobject/482943369560"
  ]
}
```

## Complete Example: Brand with Children

### Field Mappings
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
    "internalField": "parent.id",
    "externalField": "parent",
    "transformer": "shopify_reference_gid",
    "config": {
      "resourceType": "entity",
      "targetType": "metaobject"
    },
    "enabled": true
  },
  {
    "internalField": "children[].id",
    "externalField": "children",
    "transformer": "shopify_reference_gid",
    "config": {
      "resourceType": "entity",
      "targetType": "metaobject"
    },
    "enabled": true
  },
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
]
```

### Source Data
```json
{
  "id": "brand-123",
  "name": "Apple",
  "slug": "apple",
  "image": "https://cdn.example.com/brands/apple.jpg",
  "entityType": {"key": "brand"},
  "parent": null,
  "children": [
    {"id": "child-1", "name": "iPhone"},
    {"id": "child-2", "name": "iPad"},
    {"id": "child-3", "name": "Apple Watch"}
  ],
  "nodes": [
    {"id": "node-1", "name": "Apple Accessories"},
    {"id": "node-2", "name": "Repair Apple"}
  ]
}
```

### Transformed Output (Synced to Shopify)
```json
{
  "handle": "apple",
  "fields": {
    "name": "Apple",
    "type": "brand",
    "image": "gid://shopify/MediaImage/69952849084760",
    "parent": "",
    "children": [
      "gid://shopify/Metaobject/482942943576",
      "gid://shopify/Metaobject/482943402328",
      "gid://shopify/Metaobject/482943369560"
    ],
    "linked_nodes": [
      "gid://shopify/Metaobject/483001234567",
      "gid://shopify/Metaobject/483001234568"
    ]
  }
}
```

## Troubleshooting

### Issue: "shopify_reference_gid requires resourceType and targetType in config"

**Cause:** Field mapping missing required config.

**Fix:** Add config to field mapping:
```sql
UPDATE "FieldMapping"
SET config = '{"resourceType": "entity", "targetType": "metaobject"}'::jsonb
WHERE transformer = 'shopify_reference_gid'
  AND "internalField" = 'children[].id';
```

Or use the provided SQL script: `scripts/data-fixes/fix-field-mapping-config.sql`

### Issue: "Referenced resource has not been synced to Shopify yet"

**Cause:** The referenced resource hasn't been synced before trying to reference it.

**Fix:** Ensure resources are synced in the correct order:
1. Sync parent entities first
2. Then sync children
3. Finally sync resources that reference them

### Issue: Images not uploading / Rate limit errors

**Cause:** Too many concurrent requests hitting Shopify API limits.

**Fix:** Adjust environment variables in `.env`:
```bash
SHOPIFY_RATE_LIMIT_MAX_TOKENS=10        # Token bucket capacity
SHOPIFY_RATE_LIMIT_REFILL_RATE=2       # Tokens per second
SYNC_WORKER_CONCURRENCY=2               # Concurrent sync jobs
```

### Issue: Debug logs appearing in console

**Cause:** Development/testing left debug logs enabled.

**Fix:** Debug logs have been removed in the latest version.

## Performance & Rate Limiting

### Image Upload
- **Cached**: Images uploaded once, reused via SHA-256 hash
- **Rate Limited**: Token bucket (10 tokens, 2/sec refill)
- **Retry Logic**: Exponential backoff on 429 errors (1s, 2s, 4s)

### Reference Lookup
- **Database Query**: Fast lookup from SyncResource table
- **No API Calls**: References resolved locally
- **Batch Processing**: Multiple refs processed in sequence

### Concurrency
- **Worker Concurrency**: Configurable (default: 2)
- **Queue-based**: BullMQ ensures ordered processing
- **Graceful Degradation**: Continues on partial failures

## Database Schema

### SyncResource Table
Tracks synced resources and their Shopify GIDs:

```prisma
model SyncResource {
  id              String   @id @default(uuid())
  tenantId        String
  provider        String   // "shopify"
  resourceType    String   // "entity", "node", "service", "image"
  resourceId      String   // Internal ID or image hash
  targetType      String   // "metaobject", "collection", "product", "file"
  externalId      String?  // Shopify GID
  externalHandle  String?  // Shopify handle or image URL
  syncStatus      String   // "syncing", "synced", "failed", "deleted"
  syncHash        String?  // For deduplication
  lastSyncedAt    DateTime?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
}
```

## Migration Guide

If you have existing field mappings without config, run this SQL:

```sql
-- Fix all shopify_reference_gid field mappings
UPDATE "FieldMapping" fm
SET config = jsonb_build_object(
  'resourceType',
  CASE
    WHEN fm."internalField" LIKE '%nodes%' THEN 'node'
    ELSE ms."resourceType"
  END,
  'targetType', ms."targetType"
)
FROM "MappingSet" ms
WHERE fm."mappingSetId" = ms.id
  AND fm.transformer = 'shopify_reference_gid'
  AND (fm.config IS NULL OR fm.config::text = '{}' OR fm.config::text = 'null');
```

Then restart the integration service:
```bash
npm run start:integration:dev
```

## Best Practices

1. **Order Matters**: Sync resources in dependency order (parents before children)
2. **Test Incrementally**: Test with single resources before bulk sync
3. **Monitor Logs**: Check integration logs for errors and warnings
4. **Use Caching**: Let image deduplication work - don't clear SyncResource unless needed
5. **Configure Rate Limits**: Adjust based on your Shopify plan limits
6. **Verify Config**: Always include resourceType and targetType in reference configs

## Support

For issues or questions:
- Check [TRANSFORMER_REFERENCE.md](./TRANSFORMER_REFERENCE.md) for all transformer types
- Review integration logs in database: `IntegrationLog` table
- Check SyncResource table for sync status and GIDs
