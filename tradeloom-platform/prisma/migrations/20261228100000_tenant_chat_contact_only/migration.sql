-- An ended plan keeps the chat's contact form (docs/design/billing.md § 5)
ALTER TABLE "Tenant" ADD COLUMN "chatContactOnly" BOOLEAN NOT NULL DEFAULT false;
