-- CreateTable
CREATE TABLE "collection_rule_set_templates" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_type_key" TEXT NOT NULL,
    "match_policy" TEXT NOT NULL,
    "rules" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "tenant_id" TEXT NOT NULL,

    CONSTRAINT "collection_rule_set_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collection_rule_overrides" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "match_policy" TEXT,
    "rules" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "sync_resource_id" TEXT NOT NULL,

    CONSTRAINT "collection_rule_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "collection_rule_set_templates_tenant_id_idx" ON "collection_rule_set_templates"("tenant_id");

-- CreateIndex
CREATE INDEX "collection_rule_set_templates_tenant_id_provider_idx" ON "collection_rule_set_templates"("tenant_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "collection_rule_set_templates_tenant_id_provider_resource_t_key" ON "collection_rule_set_templates"("tenant_id", "provider", "resource_type", "resource_type_key");

-- CreateIndex
CREATE INDEX "collection_rule_overrides_tenant_id_idx" ON "collection_rule_overrides"("tenant_id");

-- CreateIndex
CREATE INDEX "collection_rule_overrides_sync_resource_id_idx" ON "collection_rule_overrides"("sync_resource_id");

-- CreateIndex
CREATE UNIQUE INDEX "collection_rule_overrides_tenant_id_provider_sync_resource__key" ON "collection_rule_overrides"("tenant_id", "provider", "sync_resource_id");

-- AddForeignKey
ALTER TABLE "collection_rule_set_templates" ADD CONSTRAINT "collection_rule_set_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_rule_overrides" ADD CONSTRAINT "collection_rule_overrides_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collection_rule_overrides" ADD CONSTRAINT "collection_rule_overrides_sync_resource_id_fkey" FOREIGN KEY ("sync_resource_id") REFERENCES "sync_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
