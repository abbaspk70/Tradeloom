-- A visitor's thumbs on an answer, the greeting bubble and the paths without the widget (docs/design/chatbot.md § 5)
CREATE TYPE "ChatFeedback" AS ENUM ('up', 'down');

ALTER TABLE "ChatMessage" ADD COLUMN "feedback" "ChatFeedback",
ADD COLUMN "feedbackAt" TIMESTAMP(3);

ALTER TABLE "ChatSettings" ADD COLUMN "teaserDelay" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "hiddenPaths" TEXT[] DEFAULT ARRAY[]::TEXT[];
