-- CreateTable
CREATE TABLE "entity_variants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "entity_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entity_entity_variants" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityVariantId" TEXT NOT NULL,

    CONSTRAINT "entity_entity_variants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "entity_variants_tenantId_idx" ON "entity_variants"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "entity_variants_tenantId_slug_key" ON "entity_variants"("tenantId", "slug");

-- CreateIndex
CREATE INDEX "entity_entity_variants_tenantId_idx" ON "entity_entity_variants"("tenantId");

-- CreateIndex
CREATE INDEX "entity_entity_variants_entityId_idx" ON "entity_entity_variants"("entityId");

-- CreateIndex
CREATE INDEX "entity_entity_variants_entityVariantId_idx" ON "entity_entity_variants"("entityVariantId");

-- CreateIndex
CREATE UNIQUE INDEX "entity_entity_variants_entityId_entityVariantId_key" ON "entity_entity_variants"("entityId", "entityVariantId");

-- AddForeignKey
ALTER TABLE "entity_variants" ADD CONSTRAINT "entity_variants_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_entity_variants" ADD CONSTRAINT "entity_entity_variants_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_entity_variants" ADD CONSTRAINT "entity_entity_variants_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "entities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entity_entity_variants" ADD CONSTRAINT "entity_entity_variants_entityVariantId_fkey" FOREIGN KEY ("entityVariantId") REFERENCES "entity_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
