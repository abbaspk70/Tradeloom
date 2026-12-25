-- A booking request from the chat: the time that suits the visitor (docs/design/chatbot.md step 5b)
ALTER TABLE "ChatLead" ADD COLUMN "preferredTime" TEXT;
