-- The page a service is shown on, per shop (docs/design/chatbot.md § 10)
ALTER TABLE "ChatSettings" ADD COLUMN "serviceLink" TEXT;
