-- Options are rows now (previous migration); nothing reads these columns any more
ALTER TABLE "Service" DROP COLUMN "variantKey";
ALTER TABLE "ServiceTemplate" DROP COLUMN "hasVariants",
DROP COLUMN "variantSchema";
