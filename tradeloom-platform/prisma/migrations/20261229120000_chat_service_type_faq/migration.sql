-- A service type's general FAQ entries as chat facts (docs/design/chatbot.md)
ALTER TYPE "ChatKnowledgeSource" ADD VALUE IF NOT EXISTS 'service_type_faq';
