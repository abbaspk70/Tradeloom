# Two-Stage Sync Architecture - User Guide

## Overview

The Two-Stage Sync architecture is designed to handle complex resource relationships in external platform integrations (like Shopify). It solves the problem of **bidirectional references** and **race conditions** that occur when syncing hierarchical data with parent-child relationships.

### The Problem It Solves

**Before (Single-Stage Sync):**
- Race conditions: Children could sync before parents
- Missing references: Resource A references B, but B hasn't synced yet → empty reference
- Bidirectional references impossible: Entity A ↔ Entity B creates circular dependency
- Silent failures: References fail but sync appears successful

**After (Two-Stage Sync):**
- ✅ Stage 1: Create all resources without relationships (any order, fully parallel)
- ✅ Stage 2: Update all resources with relationships (all GIDs available)
- ✅ Handles bidirectional/circular references naturally
- ✅ Clear progress tracking for both stages

## How It Works

### Stage 1: Resource Creation
1. All resources are synced to Shopify **without** `shopify_reference_gid` fields
2. Each resource gets a Shopify GID stored in the `SyncResource` table
3. `syncStage` is set to `'created'`
4. Resources can sync in parallel, in any order

### Stage 2: Relationship Building
1. Automatically triggered when Stage 1 completes
2. Updates all resources **with only** `shopify_reference_gid` fields
3. All GIDs are now available from Stage 1
4. `syncStage` is set to `'complete'`

## API Endpoints

### 1. Start Bulk Sync (Two-Stage)

**Endpoint:** `MESSAGE_PATTERNS.MANUAL_SYNC_BULK`

**Request:**
```typescript
{
  tenantId: string;
  resourceType: 'entity' | 'node' | 'service';
  options?: {
    entityTypeKey?: string;      // Optional: filter entities by type
    nodeTypeKey?: string;         // Optional: filter nodes by type
    serviceTemplateKey?: string;  // Optional: filter services by template
  };
}
```

**Response:**
```typescript
{
  success: true;
  message: "Two-stage bulk sync started for 20 entity(s)";
  count: 20;
  operationId: "uuid-here";  // Use this to track progress
}
```

**Example:**
```typescript
const result = await client.send('MANUAL_SYNC_BULK', {
  tenantId: 'tenant-123',
  resourceType: 'entity',
  options: { entityTypeKey: 'brand' }  // Only sync brand entities
});

console.log(`Started operation ${result.operationId}`);
console.log(`Syncing ${result.count} entities`);
```

---

### 2. Get Bulk Sync Progress

**Endpoint:** `GET_BULK_SYNC_PROGRESS`

**Request:**
```typescript
{
  operationId: string;
}
```

**Response:**
```typescript
{
  operationId: string;
  currentStage: 'stage1_creation' | 'stage2_relationships' | 'complete';
  totalResources: number;
  stage1: {
    status: 'in_progress' | 'completed' | 'failed';
    completed: number;
    percentage: number;
  };
  stage2: {
    status: 'in_progress' | 'completed' | 'failed' | null;
    completed: number;
    percentage: number;
  };
}
```

**Example:**
```typescript
const progress = await client.send('GET_BULK_SYNC_PROGRESS', {
  operationId: 'operation-uuid'
});

console.log(`Current stage: ${progress.currentStage}`);
console.log(`Stage 1: ${progress.stage1.percentage}% complete`);
console.log(`Stage 2: ${progress.stage2.percentage}% complete`);
```

---

### 3. Get Bulk Sync Operations

**Endpoint:** `GET_BULK_SYNC_OPERATIONS`

**Request:**
```typescript
{
  tenantId: string;
  provider?: string;  // Optional: filter by provider (e.g., 'shopify')
}
```

**Response:**
```typescript
BulkSyncOperation[] // Array of recent bulk sync operations (last 50)
```

**Example:**
```typescript
const operations = await client.send('GET_BULK_SYNC_OPERATIONS', {
  tenantId: 'tenant-123',
  provider: 'shopify'
});

operations.forEach(op => {
  console.log(`${op.id}: ${op.currentStage} - ${op.totalResources} resources`);
});
```

---

### 4. Individual Resource Sync (Unchanged)

Individual sync methods remain **backward compatible**:
- `MANUAL_SYNC_ENTITY`
- `MANUAL_SYNC_NODE`
- `MANUAL_SYNC_SERVICE`

These sync all fields in one go (no two-stage process for individual resources).

## Database Schema

### SyncResource (Enhanced)

```typescript
{
  id: string;
  tenantId: string;
  provider: string;
  resourceType: string;
  resourceId: string;
  targetType: string;
  externalId: string | null;
  externalHandle: string | null;
  syncStatus: string;

  // Two-stage sync tracking
  creationSyncedAt: DateTime | null;      // When Stage 1 completed
  relationshipsSyncedAt: DateTime | null; // When Stage 2 completed
  syncStage: string | null;               // 'created' | 'relationships_pending' | 'complete'
  pendingRelationships: Json | null;      // List of fields needing updates
  relationshipErrors: Json | null;        // Errors during Stage 2
}
```

### BulkSyncOperation (New)

```typescript
{
  id: string;
  tenantId: string;
  provider: string;
  resourceType: string;

  // Stage tracking
  currentStage: string;        // 'stage1_creation' | 'stage2_relationships' | 'complete'
  stage1Status: string;        // 'in_progress' | 'completed' | 'failed'
  stage2Status: string | null; // 'in_progress' | 'completed' | 'failed'

  // Resource counts
  totalResources: number;
  stage1Completed: number;
  stage2Completed: number;

  // Timestamps
  startedAt: DateTime | null;
  stage1CompletedAt: DateTime | null;
  stage2CompletedAt: DateTime | null;
  completedAt: DateTime | null;
}
```

## Use Cases

### 1. Syncing Brands with Products (Parent-Child)

```typescript
// Scenario: 100 brands, each with 5-50 products
// Products reference parent brand via shopify_reference_gid

const result = await client.send('MANUAL_SYNC_BULK', {
  tenantId: 'tenant-123',
  resourceType: 'entity',
  options: { entityTypeKey: 'brand' }
});

// Stage 1: All 100 brands created in Shopify (parallel)
// Stage 2: All 100 brands updated with product references

// Monitor progress
const interval = setInterval(async () => {
  const progress = await client.send('GET_BULK_SYNC_PROGRESS', {
    operationId: result.operationId
  });

  console.log(`Stage 1: ${progress.stage1.completed}/${progress.totalResources}`);
  console.log(`Stage 2: ${progress.stage2.completed}/${progress.totalResources}`);

  if (progress.currentStage === 'complete') {
    clearInterval(interval);
    console.log('✅ Sync complete!');
  }
}, 5000);
```

### 2. Bidirectional References

```typescript
// Scenario: Entity A has "partner" field → Entity B
//           Entity B has "partner" field → Entity A

// Field mappings:
// - Entity A: children[].id → children (shopify_reference_gid)
// - Entity B: children[].id → children (shopify_reference_gid)

const result = await client.send('MANUAL_SYNC_BULK', {
  tenantId: 'tenant-123',
  resourceType: 'entity'
});

// Stage 1: Both A and B created (no references yet)
// Stage 2: A updated with reference to B, B updated with reference to A
// ✅ Bidirectional reference works perfectly!
```

### 3. Content Nodes with Related Content

```typescript
// Scenario: FAQ nodes that reference related FAQs

const result = await client.send('MANUAL_SYNC_BULK', {
  tenantId: 'tenant-123',
  resourceType: 'node',
  options: { nodeTypeKey: 'faq' }
});

// Stage 1: All FAQ nodes created
// Stage 2: All FAQ nodes updated with "related_faqs" references
```

## Monitoring and Debugging

### Check Operation Status

```sql
-- Get recent bulk sync operations
SELECT
  id,
  "resourceType",
  "currentStage",
  "stage1Status",
  "stage2Status",
  "stage1Completed",
  "stage2Completed",
  "totalResources",
  "startedAt",
  "completedAt"
FROM "BulkSyncOperation"
WHERE "tenantId" = 'your-tenant-id'
ORDER BY "createdAt" DESC
LIMIT 10;
```

### Check Resource Sync Stages

```sql
-- Get resources by stage
SELECT
  "resourceType",
  "resourceId",
  "syncStage",
  "creationSyncedAt",
  "relationshipsSyncedAt",
  "relationshipErrors"
FROM "SyncResource"
WHERE "tenantId" = 'your-tenant-id'
  AND "syncStage" IS NOT NULL
ORDER BY "updatedAt" DESC
LIMIT 50;
```

### Check Failed Relationships

```sql
-- Find resources with relationship errors
SELECT
  "resourceType",
  "resourceId",
  "relationshipErrors",
  "syncStage"
FROM "SyncResource"
WHERE "tenantId" = 'your-tenant-id'
  AND "relationshipErrors" IS NOT NULL;
```

## Troubleshooting

### Issue: Stage 1 Stuck at 99%

**Cause:** One or more resources failed to sync.

**Solution:**
```sql
-- Find failed resources
SELECT * FROM "SyncResource"
WHERE "tenantId" = 'your-tenant-id'
  AND "syncStatus" = 'failed'
  AND "updatedAt" > NOW() - INTERVAL '1 hour';

-- Check integration logs
SELECT * FROM "IntegrationLog"
WHERE "tenantId" = 'your-tenant-id'
  AND "level" = 'error'
  AND "createdAt" > NOW() - INTERVAL '1 hour'
ORDER BY "createdAt" DESC;
```

### Issue: Stage 2 Not Starting

**Cause:** Stage 1 hasn't fully completed yet, or no reference fields exist.

**Solution:**
```typescript
// Check if mapping set has reference fields
const mappingSet = await prisma.mappingSet.findFirst({
  where: {
    tenantId: 'tenant-123',
    provider: 'shopify',
    resourceType: 'entity',
    isActive: true
  },
  include: {
    fieldMappings: true
  }
});

const hasReferenceFields = mappingSet.fieldMappings.some(
  fm => fm.enabled && fm.transformer === 'shopify_reference_gid'
);

console.log(`Has reference fields: ${hasReferenceFields}`);
```

### Issue: Missing References in Shopify

**Cause:** Referenced resource wasn't synced in Stage 1.

**Solution:**
```sql
-- Check if all referenced resources are synced
SELECT
  sr1."resourceId" as "referencingResource",
  sr2."resourceId" as "referencedResource",
  sr2."externalId" as "referencedGID",
  sr2."syncStage"
FROM "SyncResource" sr1
LEFT JOIN "SyncResource" sr2
  ON sr2."resourceId" = ANY(
    -- Extract IDs from children array in source data
    SELECT jsonb_array_elements_text(sr1."pendingRelationships")
  )
WHERE sr1."tenantId" = 'your-tenant-id'
  AND sr1."syncStage" = 'relationships_pending';
```

## Performance Considerations

### Rate Limiting

Shopify API has rate limits. The sync respects these with:
- **Token bucket rate limiter**: 10 tokens, refills at 2/sec
- **Worker concurrency**: 2 concurrent sync jobs (configurable)

```bash
# Adjust in .env
SHOPIFY_RATE_LIMIT_MAX_TOKENS=10
SHOPIFY_RATE_LIMIT_REFILL_RATE=2
SYNC_WORKER_CONCURRENCY=2
```

### Batch Size

For very large bulk syncs (1000+ resources):
- Stage 1: All resources queued immediately
- Stage 2: Processes all relationships (may take several minutes)
- Monitor progress via `GET_BULK_SYNC_PROGRESS`

## Best Practices

1. **Sync in Dependency Order** (when using individual sync):
   - Sync parents before children
   - For bulk sync, order doesn't matter (handled automatically)

2. **Monitor Bulk Operations**:
   - Always save the `operationId` from bulk sync
   - Poll progress every 5-10 seconds
   - Check for completion before starting new operations

3. **Handle Errors Gracefully**:
   - Stage 1 failures prevent Stage 2 (by design)
   - Stage 2 failures don't affect Stage 1 (resources created)
   - Check `relationshipErrors` field for debugging

4. **Test with Small Batches First**:
   - Use `entityTypeKey` filter to test with subset
   - Verify relationships work correctly
   - Then sync entire dataset

## Migration Guide

If you have existing synced resources that need relationship updates:

```sql
-- Find resources that need Stage 2
SELECT COUNT(*)
FROM "SyncResource"
WHERE "tenantId" = 'your-tenant-id'
  AND "syncStage" IS NULL  -- Old format (before two-stage)
  AND "externalId" IS NOT NULL;  -- Already synced

-- Trigger bulk sync to update with relationships
-- The system will skip Stage 1 (already has GIDs) and only do Stage 2
```

## See Also

- [TRANSFORMER_REFERENCE.md](./TRANSFORMER_REFERENCE.md) - All transformer types
- [SHOPIFY_GID_TRANSFORMERS.md](./SHOPIFY_GID_TRANSFORMERS.md) - GID transformer guide
- [FIX_SUMMARY.md](./FIX_SUMMARY.md) - Original issue that led to two-stage sync
