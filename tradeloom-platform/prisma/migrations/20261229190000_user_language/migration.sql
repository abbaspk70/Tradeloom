-- The dashboard's language a person chose (docs/design/languages.md); null follows the browser
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "language" TEXT;
