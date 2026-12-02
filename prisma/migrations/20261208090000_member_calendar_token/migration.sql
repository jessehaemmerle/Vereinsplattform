-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "calendarToken" TEXT NOT NULL DEFAULT gen_random_uuid();

-- CreateIndex
CREATE UNIQUE INDEX "Member_calendarToken_key" ON "Member"("calendarToken");

