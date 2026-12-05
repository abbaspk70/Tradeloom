-- CreateTable
CREATE TABLE "TradeInSettings" (
    "tenantId" TEXT NOT NULL,
    "roundingStep" INTEGER NOT NULL DEFAULT 10,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TradeInSettings_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "TradeInBasePrice" (
    "id" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "attributeValueId" TEXT,

    CONSTRAINT "TradeInBasePrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInQuestion" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "multiple" BOOLEAN NOT NULL DEFAULT false,
    "appliesToAll" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,

    CONSTRAINT "TradeInQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInAnswer" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "deductionPercent" DECIMAL(5,2) NOT NULL,
    "appliesToAll" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,

    CONSTRAINT "TradeInAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInDeduction" (
    "id" TEXT NOT NULL,
    "deductionPercent" DECIMAL(5,2) NOT NULL,
    "tenantId" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "TradeInDeduction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInQuestionEntity" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "TradeInQuestionEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeInAnswerEntity" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "answerId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "TradeInAnswerEntity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TradeInBasePrice_tenantId_idx" ON "TradeInBasePrice"("tenantId");

-- CreateIndex
CREATE INDEX "TradeInBasePrice_attributeValueId_idx" ON "TradeInBasePrice"("attributeValueId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInBasePrice_entity_value_key" ON "TradeInBasePrice"("entityId", "attributeValueId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInBasePrice_entity_no_value_key" ON "TradeInBasePrice"("entityId") WHERE ("attributeValueId" IS NULL);

-- CreateIndex
CREATE INDEX "TradeInQuestion_tenantId_idx" ON "TradeInQuestion"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInQuestion_tenantId_key_key" ON "TradeInQuestion"("tenantId", "key");

-- CreateIndex
CREATE INDEX "TradeInAnswer_tenantId_idx" ON "TradeInAnswer"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInAnswer_questionId_key_key" ON "TradeInAnswer"("questionId", "key");

-- CreateIndex
CREATE INDEX "TradeInDeduction_tenantId_idx" ON "TradeInDeduction"("tenantId");

-- CreateIndex
CREATE INDEX "TradeInDeduction_entityId_idx" ON "TradeInDeduction"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInDeduction_answerId_entityId_key" ON "TradeInDeduction"("answerId", "entityId");

-- CreateIndex
CREATE INDEX "TradeInQuestionEntity_tenantId_idx" ON "TradeInQuestionEntity"("tenantId");

-- CreateIndex
CREATE INDEX "TradeInQuestionEntity_entityId_idx" ON "TradeInQuestionEntity"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInQuestionEntity_questionId_entityId_key" ON "TradeInQuestionEntity"("questionId", "entityId");

-- CreateIndex
CREATE INDEX "TradeInAnswerEntity_tenantId_idx" ON "TradeInAnswerEntity"("tenantId");

-- CreateIndex
CREATE INDEX "TradeInAnswerEntity_entityId_idx" ON "TradeInAnswerEntity"("entityId");

-- CreateIndex
CREATE UNIQUE INDEX "TradeInAnswerEntity_answerId_entityId_key" ON "TradeInAnswerEntity"("answerId", "entityId");

-- AddForeignKey
ALTER TABLE "TradeInSettings" ADD CONSTRAINT "TradeInSettings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInBasePrice" ADD CONSTRAINT "TradeInBasePrice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInBasePrice" ADD CONSTRAINT "TradeInBasePrice_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInBasePrice" ADD CONSTRAINT "TradeInBasePrice_attributeValueId_fkey" FOREIGN KEY ("attributeValueId") REFERENCES "AttributeValue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInQuestion" ADD CONSTRAINT "TradeInQuestion_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInAnswer" ADD CONSTRAINT "TradeInAnswer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInAnswer" ADD CONSTRAINT "TradeInAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "TradeInQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInDeduction" ADD CONSTRAINT "TradeInDeduction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInDeduction" ADD CONSTRAINT "TradeInDeduction_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "TradeInAnswer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInDeduction" ADD CONSTRAINT "TradeInDeduction_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInQuestionEntity" ADD CONSTRAINT "TradeInQuestionEntity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInQuestionEntity" ADD CONSTRAINT "TradeInQuestionEntity_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "TradeInQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInQuestionEntity" ADD CONSTRAINT "TradeInQuestionEntity_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInAnswerEntity" ADD CONSTRAINT "TradeInAnswerEntity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInAnswerEntity" ADD CONSTRAINT "TradeInAnswerEntity_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "TradeInAnswer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TradeInAnswerEntity" ADD CONSTRAINT "TradeInAnswerEntity_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

