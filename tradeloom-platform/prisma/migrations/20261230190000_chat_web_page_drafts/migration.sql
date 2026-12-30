-- The content agent drafts the web pages the chatbot reads (docs/design/content-agent.md 2f)
ALTER TYPE "ChatDraftAction" ADD VALUE 'addWebPage';
ALTER TYPE "ChatDraftAction" ADD VALUE 'updateWebPage';
ALTER TYPE "ChatDraftAction" ADD VALUE 'deleteWebPage';
