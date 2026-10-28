-- AlterTable
ALTER TABLE "nodes" ADD COLUMN     "node_type_id" TEXT;

-- CreateTable
CREATE TABLE "node_types" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "node_types_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "node_types_tenantId_idx" ON "node_types"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "node_types_tenantId_key_key" ON "node_types"("tenantId", "key");

-- CreateIndex
CREATE INDEX "nodes_tenantId_node_type_id_idx" ON "nodes"("tenantId", "node_type_id");

-- AddForeignKey
ALTER TABLE "node_types" ADD CONSTRAINT "node_types_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_node_type_id_fkey" FOREIGN KEY ("node_type_id") REFERENCES "node_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;
