-- A chat-only shop's services: a category and a price range (docs/design/onboarding.md OB3)
ALTER TABLE "ChatSimpleService" ADD COLUMN "category" TEXT;
ALTER TABLE "ChatSimpleService" ADD COLUMN "priceTo" DECIMAL(10,2);
