-- Entity drafts may change an existing entity's image and alt text
ALTER TYPE "EntityDraftAction" ADD VALUE 'updateEntity';
ALTER TABLE "EntityDraft" ADD COLUMN "baseUpdatedAt" TIMESTAMP(3);
