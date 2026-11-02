-- Free-form metadata was replaced by custom fields (repair types, repairs) and entity
-- attributes (devices); the code stopped using it in the previous release. Both columns
-- were empty when this was written: stop rather than drop a value someone entered since.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Entity" WHERE "metadata" IS NOT NULL AND "metadata"::text NOT IN ('{}', 'null'))
    OR EXISTS (SELECT 1 FROM "ServiceTemplate" WHERE "metadata"::text NOT IN ('{}', 'null')) THEN
    RAISE EXCEPTION 'metadata holds values: move them to custom fields or attributes before dropping the column';
  END IF;
END $$;

-- AlterTable
ALTER TABLE "Entity" DROP COLUMN "metadata";

-- AlterTable
ALTER TABLE "ServiceTemplate" DROP COLUMN "metadata";
