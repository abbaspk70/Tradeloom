-- The chat's monthly statistics from what is still kept (docs/design/chatbot.md § 7): website
-- conversations, hand-offs and not-answered answers, leads and contacted leads. Messages left
-- unanswered over the allowance cannot be told apart afterwards and start at zero.
UPDATE "ChatLead" SET "contactedAt" = "statusChangedAt"
WHERE "status" = 'contacted' AND "contactedAt" IS NULL;

INSERT INTO "ChatMonth" ("tenantId", "month", "conversations", "notAnswered", "handedOff", "leads", "leadsContacted")
SELECT "tenantId", "month", SUM("conversations"), SUM("notAnswered"), SUM("handedOff"), SUM("leads"), SUM("leadsContacted")
FROM (
  SELECT "tenantId", to_char("createdAt", 'YYYY-MM') AS "month",
         1 AS "conversations", 0 AS "notAnswered", CASE WHEN "handedOff" THEN 1 ELSE 0 END AS "handedOff", 0 AS "leads", 0 AS "leadsContacted"
  FROM "ChatConversation" WHERE "channel" = 'widget'
  UNION ALL
  SELECT m."tenantId", to_char(m."createdAt", 'YYYY-MM'), 0, 1, 0, 0, 0
  FROM "ChatMessage" m JOIN "ChatConversation" c ON c."id" = m."conversationId"
  WHERE c."channel" = 'widget' AND m."notAnswered"
  UNION ALL
  SELECT "tenantId", to_char("createdAt", 'YYYY-MM'), 0, 0, 0, 1, 0 FROM "ChatLead"
  UNION ALL
  SELECT "tenantId", to_char("contactedAt", 'YYYY-MM'), 0, 0, 0, 0, 1 FROM "ChatLead" WHERE "contactedAt" IS NOT NULL
) AS events
GROUP BY "tenantId", "month"
ON CONFLICT ("tenantId", "month") DO NOTHING;
