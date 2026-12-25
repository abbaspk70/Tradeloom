-- The visitor's copy of the chat's contact form (docs/design/chatbot.md § 8)
ALTER TABLE "ChatSettings" ADD COLUMN "visitorCopy" BOOLEAN NOT NULL DEFAULT false;
