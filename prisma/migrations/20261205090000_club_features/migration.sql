-- CreateEnum
CREATE TYPE "RsvpStatus" AS ENUM ('YES', 'NO', 'MAYBE');

-- CreateEnum
CREATE TYPE "ResolutionResult" AS ENUM ('ANGENOMMEN', 'ABGELEHNT', 'VERTAGT');

-- CreateEnum
CREATE TYPE "SequenceType" AS ENUM ('FRST', 'RCUR');

-- CreateEnum
CREATE TYPE "DebitRunStatus" AS ENUM ('CREATED', 'BOOKED');

-- CreateEnum
CREATE TYPE "BankEntryState" AS ENUM ('OPEN', 'APPLIED', 'IGNORED');

-- AlterTable
ALTER TABLE "Club" ADD COLUMN     "creditorId" TEXT,
ADD COLUMN     "meetingNoticeDays" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "reminderAfterDays" INTEGER,
ADD COLUMN     "reminderMax" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "attendanceRecordedAt" TIMESTAMP(3),
ADD COLUMN     "rsvp" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "reminderCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "feeCategoryId" TEXT,
ADD COLUMN     "sepaBic" TEXT,
ADD COLUMN     "sepaHolder" TEXT,
ADD COLUMN     "sepaIban" TEXT,
ADD COLUMN     "sepaMandateDate" DATE,
ADD COLUMN     "sepaMandateOnline" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sepaMandateRef" TEXT;

-- AlterTable
ALTER TABLE "PlatformSettings" ADD COLUMN     "reminderAfterDays" INTEGER,
ADD COLUMN     "reminderMax" INTEGER NOT NULL DEFAULT 2;

-- CreateTable
CREATE TABLE "FeeCategory" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeeCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventResponse" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" "RsvpStatus",
    "comment" TEXT,
    "attended" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "identifier" TEXT,
    "condition" TEXT,
    "value" DECIMAL(10,2),
    "location" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "memberId" TEXT,
    "borrowerName" TEXT NOT NULL,
    "lentAt" DATE NOT NULL,
    "dueAt" DATE,
    "returnedAt" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Meeting" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "agenda" TEXT NOT NULL,
    "minutes" TEXT,
    "invitationSentAt" TIMESTAMP(3),
    "invitationCount" INTEGER,
    "eventId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Meeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resolution" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "result" "ResolutionResult" NOT NULL,
    "votesYes" INTEGER,
    "votesNo" INTEGER,
    "votesAbstain" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Resolution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectDebitRun" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "msgId" TEXT NOT NULL,
    "feeYear" INTEGER NOT NULL,
    "collectionDate" DATE NOT NULL,
    "status" "DebitRunStatus" NOT NULL DEFAULT 'CREATED',
    "totalCents" INTEGER NOT NULL,
    "count" INTEGER NOT NULL,
    "bookedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectDebitRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectDebitItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "memberId" TEXT,
    "invoiceId" TEXT,
    "name" TEXT NOT NULL,
    "iban" TEXT NOT NULL,
    "bic" TEXT,
    "mandateRef" TEXT NOT NULL,
    "mandateDate" DATE NOT NULL,
    "sequence" "SequenceType" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "endToEndId" TEXT NOT NULL,
    "returnedAt" TIMESTAMP(3),

    CONSTRAINT "DirectDebitItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankImport" (
    "id" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankEntry" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "clubId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "bookingDate" DATE NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "name" TEXT,
    "iban" TEXT,
    "text" TEXT,
    "state" "BankEntryState" NOT NULL DEFAULT 'OPEN',
    "matchKind" TEXT,
    "invoiceId" TEXT,
    "memberId" TEXT,
    "transactionId" TEXT,
    "appliedAt" TIMESTAMP(3),

    CONSTRAINT "BankEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeeCategory_clubId_name_key" ON "FeeCategory"("clubId", "name");

-- CreateIndex
CREATE INDEX "EventResponse_memberId_idx" ON "EventResponse"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "EventResponse_eventId_memberId_key" ON "EventResponse"("eventId", "memberId");

-- CreateIndex
CREATE INDEX "InventoryItem_clubId_name_idx" ON "InventoryItem"("clubId", "name");

-- CreateIndex
CREATE INDEX "Loan_itemId_idx" ON "Loan"("itemId");

-- CreateIndex
CREATE INDEX "Loan_memberId_idx" ON "Loan"("memberId");

-- CreateIndex
CREATE INDEX "Loan_clubId_returnedAt_idx" ON "Loan"("clubId", "returnedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Meeting_eventId_key" ON "Meeting"("eventId");

-- CreateIndex
CREATE INDEX "Meeting_clubId_startsAt_idx" ON "Meeting"("clubId", "startsAt");

-- CreateIndex
CREATE INDEX "Resolution_clubId_idx" ON "Resolution"("clubId");

-- CreateIndex
CREATE INDEX "Resolution_meetingId_idx" ON "Resolution"("meetingId");

-- CreateIndex
CREATE UNIQUE INDEX "DirectDebitRun_msgId_key" ON "DirectDebitRun"("msgId");

-- CreateIndex
CREATE INDEX "DirectDebitRun_clubId_createdAt_idx" ON "DirectDebitRun"("clubId", "createdAt");

-- CreateIndex
CREATE INDEX "DirectDebitItem_mandateRef_idx" ON "DirectDebitItem"("mandateRef");

-- CreateIndex
CREATE INDEX "DirectDebitItem_memberId_idx" ON "DirectDebitItem"("memberId");

-- CreateIndex
CREATE INDEX "BankImport_clubId_createdAt_idx" ON "BankImport"("clubId", "createdAt");

-- CreateIndex
CREATE INDEX "BankEntry_importId_idx" ON "BankEntry"("importId");

-- CreateIndex
CREATE UNIQUE INDEX "BankEntry_clubId_hash_key" ON "BankEntry"("clubId", "hash");

-- CreateIndex
CREATE UNIQUE INDEX "Member_clubId_sepaMandateRef_key" ON "Member"("clubId", "sepaMandateRef");

-- AddForeignKey
ALTER TABLE "Member" ADD CONSTRAINT "Member_feeCategoryId_fkey" FOREIGN KEY ("feeCategoryId") REFERENCES "FeeCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeCategory" ADD CONSTRAINT "FeeCategory_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventResponse" ADD CONSTRAINT "EventResponse_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventResponse" ADD CONSTRAINT "EventResponse_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Resolution" ADD CONSTRAINT "Resolution_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectDebitRun" ADD CONSTRAINT "DirectDebitRun_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectDebitItem" ADD CONSTRAINT "DirectDebitItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "DirectDebitRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankImport" ADD CONSTRAINT "BankImport_clubId_fkey" FOREIGN KEY ("clubId") REFERENCES "Club"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankEntry" ADD CONSTRAINT "BankEntry_importId_fkey" FOREIGN KEY ("importId") REFERENCES "BankImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

