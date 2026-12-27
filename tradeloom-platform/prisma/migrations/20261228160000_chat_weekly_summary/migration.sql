-- The weekly summary email to the shop's admins (docs/design/chatbot.md L1), on by default
ALTER TABLE "ChatSettings" ADD COLUMN "weeklySummary" BOOLEAN NOT NULL DEFAULT true;
