# Fix Summary: Shopify GID References Not Appearing

## Problem
Children and parent GID references were not appearing in synced data to Shopify. The sync payload showed:
```json
{
  "parent": "",           // Empty!
  "child_slugs": "..."   // Slugs instead of GIDs
  // Missing: children GIDs field
}
```

## Root Cause
Field mappings for `shopify_reference_gid` transformer were **missing the required `config` object**:
- ✅ Had correct `internalField`: `children[].id`, `parent.id`
- ✅ Had correct `externalField`: `fields.children`, `fields.parent`
- ✅ Had correct `transformer`: `shopify_reference_gid`
- ❌ **Missing `config`**: Should have `{"resourceType": "entity", "targetType": "metaobject"}`

## Solution Applied

### 1. Created SQL Fix Script
Created `scripts/data-fixes/fix-field-mapping-config.sql` that updates all `shopify_reference_gid` field mappings to include proper config:

```sql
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

### 2. Executed Fix
```bash
cd tradeloom-platform
cat scripts/data-fixes/fix-field-mapping-config.sql | npx prisma db execute --stdin
```

### 3. Restarted Service
```bash
pkill -f "integration-service"
npm run start:integration:dev
```

### 4. Added Debug Logging (Temporary)
Added comprehensive debug logging to identify the issue, then removed it after verification.

## Result
✅ Children GIDs now appear correctly:
```json
{
  "name": "Apple",
  "type": "brand",
  "image": "gid://shopify/MediaImage/69952849084760",
  "children": [
    "gid://shopify/Metaobject/482942943576",  // iPhone
    "gid://shopify/Metaobject/482943402328",  // iPad
    "gid://shopify/Metaobject/482943369560"   // Apple Watch
  ],
  "parent": ""
}
```

✅ No errors in transformation
✅ Relationships maintained in Shopify

## Files Created/Modified

### Created:
1. `TRANSFORMER_REFERENCE.md` - Complete guide to all transformers
2. `SHOPIFY_GID_TRANSFORMERS.md` - Deep dive into GID transformers
3. `FIX_SUMMARY.md` - This file
4. `scripts/data-fixes/fix-field-mapping-config.sql` - SQL fix script
5. ~~`fix-field-mapping-config.js`~~ - removed (was unused)

### Modified:
1. `shopify.adapter.ts` - Added/removed debug logging
2. Integration service restarted to pick up DB changes

## How to Prevent This Issue

When creating field mappings for `shopify_reference_gid` transformer, **always include config**:

### Via API/Frontend:
```typescript
{
  internalField: "children[].id",
  externalField: "fields.children",
  transformer: "shopify_reference_gid",
  config: {
    resourceType: "entity",    // entity, node, service, category
    targetType: "metaobject"   // metaobject, collection, product
  },
  enabled: true
}
```

### Via SQL:
```sql
INSERT INTO "FieldMapping" (
  "mappingSetId",
  "internalField",
  "externalField",
  "transformer",
  "config",
  "enabled"
) VALUES (
  'mapping-set-id',
  'children[].id',
  'fields.children',
  'shopify_reference_gid',
  '{"resourceType": "entity", "targetType": "metaobject"}'::jsonb,
  true
);
```

## Testing

To verify the fix is working:
1. Trigger a sync for an entity with children
2. Check integration logs: `SELECT * FROM "IntegrationLog" ORDER BY "createdAt" DESC LIMIT 10;`
3. Verify payload includes GID arrays
4. Check Shopify metaobject to confirm references are present

## Performance Impact
- ✅ No performance impact - references are DB lookups (no API calls)
- ✅ Rate limiting still in effect for image uploads
- ✅ Worker concurrency unchanged (2 concurrent jobs)

## Next Steps
1. ✅ Fixed - Children GIDs appearing correctly
2. ✅ Documented - Complete guides created
3. ✅ Tested - Verified working with Apple brand entity
4. 📋 Optional: Update frontend to validate config when creating field mappings

## Support Files
- `TRANSFORMER_REFERENCE.md` - All transformer types
- `SHOPIFY_GID_TRANSFORMERS.md` - GID transformers guide
- `scripts/data-fixes/fix-field-mapping-config.sql` - Reusable fix script

## Environment Variables
No changes needed - using existing configuration:
```bash
SHOPIFY_RATE_LIMIT_MAX_TOKENS=10
SHOPIFY_RATE_LIMIT_REFILL_RATE=2
SYNC_WORKER_CONCURRENCY=2
```
