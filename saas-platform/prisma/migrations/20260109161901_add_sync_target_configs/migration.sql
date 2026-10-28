-- CreateTable
CREATE TABLE "sync_target_configs" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_type_key" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "template_suffix" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "tenant_id" TEXT NOT NULL,

    CONSTRAINT "sync_target_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sync_target_configs_tenant_id_idx" ON "sync_target_configs"("tenant_id");

-- CreateIndex
CREATE INDEX "sync_target_configs_tenant_id_provider_idx" ON "sync_target_configs"("tenant_id", "provider");

-- CreateIndex
CREATE INDEX "sync_target_configs_tenant_id_provider_resource_type_idx" ON "sync_target_configs"("tenant_id", "provider", "resource_type");

-- CreateIndex
CREATE UNIQUE INDEX "sync_target_configs_tenant_id_provider_resource_type_resour_key" ON "sync_target_configs"("tenant_id", "provider", "resource_type", "resource_type_key", "target_type");

-- AddForeignKey
ALTER TABLE "sync_target_configs" ADD CONSTRAINT "sync_target_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
