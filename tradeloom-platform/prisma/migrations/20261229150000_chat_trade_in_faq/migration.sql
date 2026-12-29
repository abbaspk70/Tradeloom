-- The trade-in pages' shared FAQ entries as chat facts (docs/design/chatbot.md)
ALTER TYPE "ChatKnowledgeSource" ADD VALUE IF NOT EXISTS 'trade_in_faq';
