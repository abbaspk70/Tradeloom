-- The trade-in estimate in the chat (docs/design/chatbot.md step 5a)
ALTER TABLE "ChatKnowledge" ADD COLUMN "data" JSONB;
ALTER TABLE "ChatSettings" ADD COLUMN "tradeInLink" TEXT;
