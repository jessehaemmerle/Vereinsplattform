-- AlterTable
ALTER TABLE "Club" ADD COLUMN     "birthdayMails" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "birthdayText" TEXT;

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "birthdayMailYear" INTEGER;

