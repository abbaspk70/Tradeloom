-- What a shop's plan gives (docs/design/chatbot.md § 1). Existing shops get every feature.
CREATE TYPE "TenantFeature" AS ENUM ('chat', 'catalog', 'store_sync', 'trade_in');

ALTER TABLE "Tenant" ADD COLUMN "features" "TenantFeature"[] NOT NULL DEFAULT ARRAY['chat', 'catalog', 'store_sync', 'trade_in']::"TenantFeature"[];
