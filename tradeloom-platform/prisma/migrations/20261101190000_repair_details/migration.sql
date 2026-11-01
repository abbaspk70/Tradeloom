-- CreateEnum
CREATE TYPE "PartAvailability" AS ENUM ('in_stock', 'order', 'unavailable');

-- AlterTable
ALTER TABLE "Service" ADD COLUMN "availability" "PartAvailability" NOT NULL DEFAULT 'in_stock',
ADD COLUMN "durationMinutes" INTEGER,
ADD COLUMN "leadTimeDays" INTEGER;

-- AlterTable
ALTER TABLE "ServiceTemplate" ADD COLUMN "durationMinutes" INTEGER,
ADD COLUMN "warrantyMonths" INTEGER;

-- Part types stored warranty as text ("12 Månader"); it becomes warrantyMonths.
-- Text starting with a number converts (years when it says år/year); empty text is
-- dropped; anything else is kept as is for manual entry.
UPDATE "ServiceTemplate" t
SET "variantSchema" = jsonb_set(
  t."variantSchema",
  '{options}',
  (
    SELECT jsonb_agg(
      CASE
        WHEN o ? 'warranty' AND (o->>'warranty') ~ '^\s*\d+' THEN
          (o - 'warranty') || jsonb_build_object(
            'warrantyMonths',
            substring(o->>'warranty' from '\d+')::int
              * CASE WHEN (o->>'warranty') ~* '(år|year)' THEN 12 ELSE 1 END
          )
        WHEN o ? 'warranty' AND btrim(coalesce(o->>'warranty', '')) = '' THEN o - 'warranty'
        ELSE o
      END
      ORDER BY ord
    )
    FROM jsonb_array_elements(t."variantSchema"->'options') WITH ORDINALITY AS e(o, ord)
  )
)
WHERE jsonb_typeof(t."variantSchema"->'options') = 'array'
  AND jsonb_array_length(t."variantSchema"->'options') > 0;
