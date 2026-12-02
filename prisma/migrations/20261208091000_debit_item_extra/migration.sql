-- AlterTable
ALTER TABLE "DirectDebitItem" ADD COLUMN     "extra" BOOLEAN NOT NULL DEFAULT false;


-- Until now only "extra" collections remembered their booking.
UPDATE "DirectDebitItem" SET "extra" = true WHERE "transactionId" IS NOT NULL;
