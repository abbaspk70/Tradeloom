-- Confirm booking on a chat lead (docs/design/chatbot.md step 5c), a booking link per simple service
ALTER TYPE "ChatLeadStatus" ADD VALUE 'booked' BEFORE 'closed';

ALTER TABLE "ChatLead" ADD COLUMN "bookedTime" TEXT,
ADD COLUMN "bookedAt" TIMESTAMP(3);

ALTER TABLE "ChatSimpleService" ADD COLUMN "bookingLink" TEXT;
