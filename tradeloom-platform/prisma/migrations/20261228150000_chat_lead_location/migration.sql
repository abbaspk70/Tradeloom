-- A chat lead's location (docs/design/chatbot.md step 5c): the contact form's choice, or the shop's in Confirm booking
ALTER TABLE "ChatLead" ADD COLUMN "locationId" TEXT;

CREATE INDEX "ChatLead_locationId_idx" ON "ChatLead"("locationId");

ALTER TABLE "ChatLead" ADD CONSTRAINT "ChatLead_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "ShopLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
