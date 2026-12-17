-- An attribute can take one value per entity (docs/design/attributes.md)
ALTER TABLE "EntityAttribute" ADD COLUMN "singleValue" BOOLEAN NOT NULL DEFAULT false;
