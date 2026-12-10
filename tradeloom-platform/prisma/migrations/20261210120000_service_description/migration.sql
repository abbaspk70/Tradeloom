-- A service's own description; empty sends its type's (docs/design/repair-page-data.md)
ALTER TABLE "Service" ADD COLUMN "descriptionHtml" TEXT;
