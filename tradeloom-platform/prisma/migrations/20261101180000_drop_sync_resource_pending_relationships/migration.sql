-- Never written or read: Stage 2 records its state in syncStage and relationshipErrors
ALTER TABLE "SyncResource" DROP COLUMN IF EXISTS "pendingRelationships";
