-- The widget's look (Chat → Look, docs/design/chatbot.md § 5); defaults keep every shop's widget as it was
ALTER TABLE "ChatSettings" ADD COLUMN "subtitle" TEXT NOT NULL DEFAULT '',
ADD COLUMN "logoUrl" TEXT,
ADD COLUMN "position" TEXT NOT NULL DEFAULT 'right',
ADD COLUMN "sideMargin" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN "bottomMargin" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN "launcherLabel" TEXT NOT NULL DEFAULT '',
ADD COLUMN "suggestions" TEXT[] DEFAULT ARRAY[]::TEXT[];
