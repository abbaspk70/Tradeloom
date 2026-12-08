-- The service type's old display columns (docs/design/service-model.md, step 5b).
-- ui.icon moved to iconUrl and isPrimary to the custom field is_primary on 2026-12-05;
-- since 2026-12-08 no code reads or sends either column.
ALTER TABLE "ServiceTemplate" DROP COLUMN IF EXISTS "ui";
ALTER TABLE "ServiceTemplate" DROP COLUMN IF EXISTS "isPrimary";
