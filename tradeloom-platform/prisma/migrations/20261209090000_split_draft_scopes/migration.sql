-- content:draft is split into pages:draft, services:draft and prices:draft
-- (docs/design/content-agent.md, design 1a). Tokens and Claude connections that could
-- draft keep everything they could draft before; codes waiting to be exchanged too.
UPDATE "ApiToken"
SET "scopes" = array_remove("scopes", 'content:draft') || ARRAY['pages:draft', 'services:draft', 'prices:draft']
WHERE 'content:draft' = ANY("scopes");

UPDATE "OAuthAuthorizationCode"
SET "scopes" = array_remove("scopes", 'content:draft') || ARRAY['pages:draft', 'services:draft', 'prices:draft']
WHERE 'content:draft' = ANY("scopes");
