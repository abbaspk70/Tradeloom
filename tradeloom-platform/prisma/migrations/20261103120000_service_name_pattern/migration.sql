-- How a service type names its services (null = the default pattern)
ALTER TABLE "ServiceTemplate" ADD COLUMN "namePattern" TEXT;
