# Integration Service - API Reference

## Overview

The Integration Service provides APIs for syncing resources to external platforms (Shopify, WooCommerce). It supports both individual resource sync and bulk operations with two-stage sync for handling relationships.

**Base Service:** `integration-service` (TCP microservice on port 4007)

## Sync Operations

### Individual Sync

#### Sync Single Entity

**Pattern:** `MESSAGE_PATTERNS.MANUAL_SYNC_ENTITY`

**Description:** Sync a single entity to all active external connections.

**Request:**
```typescript
{
  tenantId: string;
  entityId: string;
}
```

**Response:**
```typescript
{
  success: boolean;
  message: string;
}
```

**Example:**
```typescript
const result = await integrationClient.send('manual.sync.entity', {
  tenantId: 'tenant-123',
  entityId: 'entity-456'
});
```

---

#### Sync Single Node

**Pattern:** `MESSAGE_PATTERNS.MANUAL_SYNC_NODE`

**Request:**
```typescript
{
  tenantId: string;
  nodeId: string;
}
```

**Response:**
```typescript
{
  success: boolean;
  message: string;
}
```

---

#### Sync Single Service

**Pattern:** `MESSAGE_PATTERNS.MANUAL_SYNC_SERVICE`

**Request:**
```typescript
{
  tenantId: string;
  serviceId: string;
}
```

**Response:**
```typescript
{
  success: boolean;
  message: string;
}
```

---

### Bulk Sync (Two-Stage)

#### Start Bulk Sync

**Pattern:** `MESSAGE_PATTERNS.MANUAL_SYNC_BULK`

**Description:** Start a two-stage bulk sync operation. Resources are created first (Stage 1), then relationships are built (Stage 2).

**Request:**
```typescript
{
  tenantId: string;
  resourceType: 'entity' | 'node' | 'service';
  options?: {
    entityTypeKey?: string;      // Filter: only sync entities of this type
    nodeTypeKey?: string;         // Filter: only sync nodes of this type
    serviceTemplateKey?: string;  // Filter: only sync services using this template
  };
}
```

**Response:**
```typescript
{
  success: boolean;
  message: string;
  count: number;        // Total resources to sync
  operationId: string;  // Use this to track progress
}
```

**Example:**
```typescript
// Sync all brand entities
const result = await integrationClient.send('manual.sync.bulk', {
  tenantId: 'tenant-123',
  resourceType: 'entity',
  options: { entityTypeKey: 'brand' }
});

console.log(`Operation ${result.operationId} started`);
console.log(`Syncing ${result.count} brands`);
```

---

#### Sync All Entities

**Pattern:** `MESSAGE_PATTERNS.MANUAL_SYNC_ALL_ENTITIES`

**Description:** Convenience endpoint for syncing all entities (or filtered by type).

**Request:**
```typescript
{
  tenantId: string;
  entityTypeKey?: string;  // Optional filter
}
```

**Response:**
```typescript
{
  success: boolean;
  message: string;
  count: number;
  operationId: string;
}
```

---

#### Sync All Nodes

**Pattern:** `MESSAGE_PATTERNS.MANUAL_SYNC_ALL_NODES`

**Request:**
```typescript
{
  tenantId: string;
  nodeTypeKey?: string;
}
```

**Response:**
```typescript
{
  success: boolean;
  message: string;
  count: number;
  operationId: string;
}
```

---

#### Sync All Services

**Pattern:** `MESSAGE_PATTERNS.MANUAL_SYNC_ALL_SERVICES`

**Request:**
```typescript
{
  tenantId: string;
  serviceTemplateKey?: string;
}
```

**Response:**
```typescript
{
  success: boolean;
  message: string;
  count: number;
  operationId: string;
}
```

---

### Monitoring & Progress

#### Get Bulk Sync Progress

**Pattern:** `GET_BULK_SYNC_PROGRESS`

**Description:** Get real-time progress of a bulk sync operation across both stages.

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
const progress = await integrationClient.send('GET_BULK_SYNC_PROGRESS', {
  operationId: 'operation-uuid'
});

if (progress.currentStage === 'stage1_creation') {
  console.log(`Creating resources: ${progress.stage1.percentage}%`);
} else if (progress.currentStage === 'stage2_relationships') {
  console.log(`Building relationships: ${progress.stage2.percentage}%`);
} else {
  console.log('✅ Sync complete!');
}
```

---

#### Get Bulk Sync Operations

**Pattern:** `GET_BULK_SYNC_OPERATIONS`

**Description:** List recent bulk sync operations for a tenant.

**Request:**
```typescript
{
  tenantId: string;
  provider?: string;  // Optional: 'shopify', 'woocommerce', etc.
}
```

**Response:**
```typescript
BulkSyncOperation[]  // Array of up to 50 recent operations
```

**BulkSyncOperation Structure:**
```typescript
{
  id: string;
  tenantId: string;
  provider: string;
  resourceType: string;
  currentStage: string;
  stage1Status: string;
  stage2Status: string | null;
  totalResources: number;
  stage1Completed: number;
  stage2Completed: number;
  startedAt: Date | null;
  stage1CompletedAt: Date | null;
  stage2CompletedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
```

**Example:**
```typescript
const operations = await integrationClient.send('GET_BULK_SYNC_OPERATIONS', {
  tenantId: 'tenant-123',
  provider: 'shopify'
});

operations.forEach(op => {
  const progress = `${op.stage1Completed}/${op.totalResources}`;
  console.log(`${op.id}: ${op.currentStage} (${progress})`);
});
```

---

## Configuration Management

### External Connections

#### Create Connection

**Pattern:** `MESSAGE_PATTERNS.CREATE_EXTERNAL_CONNECTION`

**Request:**
```typescript
{
  tenantId: string;
  provider: string;      // 'shopify', 'woocommerce'
  name?: string;
  credentials: {
    shop_domain: string;    // For Shopify
    access_token: string;   // For Shopify
    // ... other provider-specific credentials
  };
  isActive?: boolean;
}
```

---

#### Get Connections

**Pattern:** `MESSAGE_PATTERNS.GET_EXTERNAL_CONNECTIONS`

**Request:**
```typescript
{
  tenantId: string;
}
```

---

### Mapping Sets

#### Create Mapping Set

**Pattern:** `MESSAGE_PATTERNS.CREATE_MAPPING_SET`

**Request:**
```typescript
{
  tenantId: string;
  provider: string;
  resourceType: string;   // 'entity', 'node', 'service'
  targetType: string;     // 'metaobject', 'collection', 'product'
  targetSubtype?: string; // e.g., metaobject type handle
  isActive?: boolean;
}
```

---

#### Add Field Mapping

**Pattern:** `MESSAGE_PATTERNS.CREATE_FIELD_MAPPING`

**Request:**
```typescript
{
  tenantId: string;
  mappingSetId: string;
  internalField: string;      // 'name', 'parent.id', 'children[].id'
  externalField: string;      // 'title', 'parent', 'children'
  transformer: string;        // 'string', 'shopify_reference_gid', etc.
  config?: {
    resourceType?: string;    // For shopify_reference_gid: 'entity', 'node', 'service'
    targetType?: string;      // For shopify_reference_gid: 'metaobject', 'collection', 'product'
  };
  enabled?: boolean;
  position?: number;
}
```

**Important:** For `shopify_reference_gid` transformer, **always include config** with `resourceType` and `targetType`.

**Example:**
```typescript
// Map children entity IDs to Shopify metaobject references
await integrationClient.send('mapping.field.create', {
  tenantId: 'tenant-123',
  mappingSetId: 'mapping-set-id',
  internalField: 'children[].id',
  externalField: 'children',
  transformer: 'shopify_reference_gid',
  config: {
    resourceType: 'entity',
    targetType: 'metaobject'
  },
  enabled: true
});
```

---

## Provider Metadata

### Get Providers

**Pattern:** `MESSAGE_PATTERNS.GET_PROVIDERS`

**Description:** Get list of supported providers.

---

### Get Target Types

**Pattern:** `MESSAGE_PATTERNS.GET_TARGET_TYPES`

**Request:**
```typescript
{
  provider: string;
}
```

---

### Get Transformers

**Pattern:** `MESSAGE_PATTERNS.GET_TRANSFORMERS`

**Request:**
```typescript
{
  provider: string;
}
```

---

## Integration Logs

### Get Logs

**Pattern:** `MESSAGE_PATTERNS.GET_INTEGRATION_LOGS`

**Request:**
```typescript
{
  tenantId: string;
  provider?: string;
  level?: 'info' | 'warning' | 'error';
  limit?: number;
}
```

**Response:**
```typescript
IntegrationLog[]
```

---

## Error Handling

All endpoints follow consistent error handling:

**Success Response:**
```typescript
{
  success: true,
  // ... additional data
}
```

**Error Response:**
```typescript
{
  success: false,
  message: string,
  error?: string
}
```

**Common Error Codes:**
- `NotFoundException`: Resource not found (404)
- `BadRequestException`: Invalid input (400)
- `UnauthorizedException`: Authentication failed (401)

---

## Rate Limiting

Shopify API rate limits are enforced:
- **Token Bucket**: 10 tokens max, refills at 2/sec
- **Worker Concurrency**: 2 concurrent sync jobs
- **Auto-retry**: 3 retries with exponential backoff on 429 errors

Configure via environment variables:
```bash
SHOPIFY_RATE_LIMIT_MAX_TOKENS=10
SHOPIFY_RATE_LIMIT_REFILL_RATE=2
SYNC_WORKER_CONCURRENCY=2
```

---

## Usage Examples

### Complete Sync Workflow

```typescript
// 1. Create external connection
await integrationClient.send('connection.create', {
  tenantId: 'tenant-123',
  provider: 'shopify',
  credentials: {
    shop_domain: 'mystore.myshopify.com',
    access_token: 'shpat_xxxxx'
  }
});

// 2. Create mapping set
const mappingSet = await integrationClient.send('mapping.set.create', {
  tenantId: 'tenant-123',
  provider: 'shopify',
  resourceType: 'entity',
  targetType: 'metaobject',
  targetSubtype: 'brand'
});

// 3. Add field mappings
await integrationClient.send('mapping.field.create', {
  tenantId: 'tenant-123',
  mappingSetId: mappingSet.id,
  internalField: 'name',
  externalField: 'name',
  transformer: 'string',
  enabled: true
});

await integrationClient.send('mapping.field.create', {
  tenantId: 'tenant-123',
  mappingSetId: mappingSet.id,
  internalField: 'children[].id',
  externalField: 'children',
  transformer: 'shopify_reference_gid',
  config: { resourceType: 'entity', targetType: 'metaobject' },
  enabled: true
});

// 4. Start bulk sync
const syncResult = await integrationClient.send('manual.sync.bulk', {
  tenantId: 'tenant-123',
  resourceType: 'entity',
  options: { entityTypeKey: 'brand' }
});

// 5. Monitor progress
const checkProgress = setInterval(async () => {
  const progress = await integrationClient.send('GET_BULK_SYNC_PROGRESS', {
    operationId: syncResult.operationId
  });

  console.log(`Stage: ${progress.currentStage}`);
  console.log(`Stage 1: ${progress.stage1.percentage}%`);
  console.log(`Stage 2: ${progress.stage2.percentage}%`);

  if (progress.currentStage === 'complete') {
    clearInterval(checkProgress);
    console.log('✅ Sync complete!');
  }
}, 5000);
```

---

## See Also

- [TWO_STAGE_SYNC_GUIDE.md](./TWO_STAGE_SYNC_GUIDE.md) - Complete guide to two-stage sync
- [TRANSFORMER_REFERENCE.md](./TRANSFORMER_REFERENCE.md) - All transformer types
- [SHOPIFY_GID_TRANSFORMERS.md](./SHOPIFY_GID_TRANSFORMERS.md) - GID transformers guide
