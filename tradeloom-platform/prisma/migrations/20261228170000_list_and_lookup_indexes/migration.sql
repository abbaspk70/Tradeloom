-- Standard Practice audit A5: indexes for the per-job sync-resource lookup without a
-- provider, and for the tenant lists sorted by createdAt (sync resources, logs, sync
-- jobs, trade-in requests). IF NOT EXISTS: safe on a database that already has them.
CREATE INDEX IF NOT EXISTS "SyncResource_tenantId_resourceType_resourceId_idx" ON "SyncResource"("tenantId", "resourceType", "resourceId");
CREATE INDEX IF NOT EXISTS "SyncResource_tenantId_createdAt_idx" ON "SyncResource"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "IntegrationLog_tenantId_createdAt_idx" ON "IntegrationLog"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "SyncJob_tenantId_createdAt_idx" ON "SyncJob"("tenantId", "createdAt");
CREATE INDEX IF NOT EXISTS "TradeInRequest_tenantId_createdAt_idx" ON "TradeInRequest"("tenantId", "createdAt");
