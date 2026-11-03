-- Service.icon was never set (0 of 549 services on 2026-11-03) nor mapped; the store
-- shows the repair type's ui.icon (docs/design/service-model.md, G13)
ALTER TABLE "Service" DROP COLUMN "icon";
