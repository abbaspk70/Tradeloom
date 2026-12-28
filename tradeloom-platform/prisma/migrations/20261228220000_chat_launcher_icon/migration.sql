-- The chat button's icon (Chat → Look, CHAT_LAUNCHER_ICONS). Every shop, also those already
-- live, gets the robot; the plain chat bubble stays one of the choices.
ALTER TABLE "ChatSettings" ADD COLUMN "launcherIcon" TEXT NOT NULL DEFAULT 'robot';
