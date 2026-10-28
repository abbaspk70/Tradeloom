-- AlterTable
ALTER TABLE "service_templates" ADD COLUMN     "hasVariants" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "variantSchema" DROP NOT NULL,
ALTER COLUMN "variantSchema" DROP DEFAULT;
