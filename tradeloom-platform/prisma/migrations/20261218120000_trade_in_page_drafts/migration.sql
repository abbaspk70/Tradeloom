-- Trade-in page texts drafted by the content agent (a device's own texts, the shared templates and FAQ)
ALTER TYPE "TradeInDraftAction" ADD VALUE IF NOT EXISTS 'setTradeInPageText';
ALTER TYPE "TradeInDraftAction" ADD VALUE IF NOT EXISTS 'setTradeInPageTemplates';
