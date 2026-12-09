-- New services drafted by the content agent (docs/design/content-agent.md, design 2c)
ALTER TYPE "ServiceDraftAction" ADD VALUE IF NOT EXISTS 'createService' BEFORE 'updateService';

-- A new service has no updatedAt to compare with
ALTER TABLE "ServiceDraft" ALTER COLUMN "baseUpdatedAt" DROP NOT NULL;
