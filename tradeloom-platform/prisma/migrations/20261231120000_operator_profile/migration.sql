-- Tradeloom's own company details, one row, every field empty until the company exists
CREATE TABLE "OperatorProfile" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "legalName" TEXT,
    "orgNumber" TEXT,
    "vatNumber" TEXT,
    "address" TEXT,
    "supportEmail" TEXT,
    "websiteUrl" TEXT,
    "termsUrl" TEXT,
    "privacyUrl" TEXT,
    "dpaUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperatorProfile_pkey" PRIMARY KEY ("id")
);

INSERT INTO "OperatorProfile" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP);
