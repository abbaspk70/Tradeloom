-- The bot searches the shop's online store for product questions (docs/design/chatbot.md § 11, S2)
CREATE TYPE "ChatProductPlatform" AS ENUM ('shopify', 'woocommerce');

ALTER TABLE "ChatSettings" ADD COLUMN "productPlatform" "ChatProductPlatform",
ADD COLUMN "productStore" TEXT;
