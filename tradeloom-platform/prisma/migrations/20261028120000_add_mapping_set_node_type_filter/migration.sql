-- MappingSet.nodeTypeFilter exists in schema.prisma but no migration created it
-- (it was added with `db push`). IF NOT EXISTS keeps this a no-op on databases
-- that already have the column.
ALTER TABLE "MappingSet" ADD COLUMN IF NOT EXISTS "nodeTypeFilter" TEXT[];
