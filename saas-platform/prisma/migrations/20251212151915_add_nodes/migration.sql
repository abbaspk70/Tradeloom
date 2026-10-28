-- CreateTable
CREATE TABLE "node_groups" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "iconUrl" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "node_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nodes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "usageType" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isMenuItem" BOOLEAN NOT NULL DEFAULT false,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT,
    "shortDescription" TEXT,
    "descriptionHtml" TEXT,
    "seoTitle" TEXT,
    "seoDescription" TEXT,
    "imageAltText" TEXT,
    "imageUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entityId" TEXT,
    "nodeGroupId" TEXT,
    "parentId" TEXT,

    CONSTRAINT "nodes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "node_groups_tenantId_idx" ON "node_groups"("tenantId");

-- CreateIndex
CREATE INDEX "nodes_tenantId_parentId_idx" ON "nodes"("tenantId", "parentId");

-- CreateIndex
CREATE INDEX "nodes_tenantId_entityId_idx" ON "nodes"("tenantId", "entityId");

-- CreateIndex
CREATE INDEX "nodes_tenantId_nodeGroupId_idx" ON "nodes"("tenantId", "nodeGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "nodes_tenantId_slug_key" ON "nodes"("tenantId", "slug");

-- AddForeignKey
ALTER TABLE "node_groups" ADD CONSTRAINT "node_groups_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_nodeGroupId_fkey" FOREIGN KEY ("nodeGroupId") REFERENCES "node_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
