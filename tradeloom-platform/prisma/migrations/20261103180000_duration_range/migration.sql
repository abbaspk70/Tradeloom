-- A repair time can be a range ("30–60 min"): the upper end next to durationMinutes
ALTER TABLE "ServiceTemplate" ADD COLUMN IF NOT EXISTS "durationMaxMinutes" INTEGER;
ALTER TABLE "ServiceOption" ADD COLUMN IF NOT EXISTS "durationMaxMinutes" INTEGER;
ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "durationMaxMinutes" INTEGER;
