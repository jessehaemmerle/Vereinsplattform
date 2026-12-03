-- CreateEnum
CREATE TYPE "MailingKind" AS ENUM ('CIRCULAR', 'EVENT', 'MEETING');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "EmailLog" ADD COLUMN     "body" TEXT,
ADD COLUMN     "finishedAt" TIMESTAMP(3),
ADD COLUMN     "kind" "MailingKind" NOT NULL DEFAULT 'CIRCULAR',
ADD COLUMN     "meetingId" TEXT,
ADD COLUMN     "replyTo" TEXT,
ADD COLUMN     "total" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "EmailDelivery" (
    "id" TEXT NOT NULL,
    "logId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "values" JSONB NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailDelivery_logId_status_idx" ON "EmailDelivery"("logId", "status");

-- CreateIndex
CREATE INDEX "EmailDelivery_memberId_idx" ON "EmailDelivery"("memberId");

-- AddForeignKey
ALTER TABLE "EmailDelivery" ADD CONSTRAINT "EmailDelivery_logId_fkey" FOREIGN KEY ("logId") REFERENCES "EmailLog"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailDelivery" ADD CONSTRAINT "EmailDelivery_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Mailings sent before this change are complete as they stand.
UPDATE "EmailLog" SET "finishedAt" = "sentAt", "total" = "recipients" + "failed";
