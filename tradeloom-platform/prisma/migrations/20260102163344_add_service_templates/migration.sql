-- CreateTable
CREATE TABLE "service_templates" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "description" JSONB NOT NULL DEFAULT '{}',
    "variantSchema" JSONB NOT NULL DEFAULT '{}',
    "ui" JSONB NOT NULL DEFAULT '{}',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_templates_key_key" ON "service_templates"("key");

-- CreateIndex
CREATE UNIQUE INDEX "service_templates_slug_key" ON "service_templates"("slug");
