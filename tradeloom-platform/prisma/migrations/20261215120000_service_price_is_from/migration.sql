-- A service's price can be a starting price (docs/design/repair-page-data.md)
ALTER TABLE "Service" ADD COLUMN "priceIsFrom" BOOLEAN NOT NULL DEFAULT false;
