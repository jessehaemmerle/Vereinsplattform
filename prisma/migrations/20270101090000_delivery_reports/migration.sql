-- AlterTable
ALTER TABLE "EmailDelivery" ADD COLUMN     "bouncedAt" TIMESTAMP(3),
ADD COLUMN     "failureReportedAt" TIMESTAMP(3),
ADD COLUMN     "providerId" TEXT;

-- AlterTable
ALTER TABLE "EmailLog" ADD COLUMN     "senderId" TEXT;

-- CreateIndex
CREATE INDEX "EmailDelivery_providerId_idx" ON "EmailDelivery"("providerId");

-- CreateIndex
CREATE INDEX "EmailDelivery_status_failureReportedAt_idx" ON "EmailDelivery"("status", "failureReportedAt");

-- AddForeignKey
ALTER TABLE "EmailLog" ADD CONSTRAINT "EmailLog_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Failures of mailings sent before this change were seen in the delivery log at the time: they are not put into
-- a summary for the sender afterwards.
UPDATE "EmailDelivery" SET "failureReportedAt" = CURRENT_TIMESTAMP WHERE "status" = 'FAILED';
