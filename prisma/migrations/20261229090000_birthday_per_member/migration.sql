-- CreateEnum
CREATE TYPE "TemplatePurpose" AS ENUM ('BIRTHDAY');

-- AlterTable
ALTER TABLE "EmailTemplate" ADD COLUMN     "purpose" "TemplatePurpose";

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "birthdayMail" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "EmailTemplate_clubId_purpose_key" ON "EmailTemplate"("clubId", "purpose");

-- The club's own birthday text becomes its birthday template (edited under "Nachrichten" from now on).
INSERT INTO "EmailTemplate" ("id", "clubId", "name", "subject", "body", "purpose")
SELECT gen_random_uuid()::text, "id", 'Geburtstagsgruß', 'Alles Gute zum Geburtstag, {{vorname}}!', "birthdayText", 'BIRTHDAY'
FROM "Club"
WHERE "birthdayText" IS NOT NULL AND btrim("birthdayText") <> '';

-- Greetings now also need the tick at the member. Clubs that had switched them on greeted every member:
-- they keep doing so, with the tick set for all their members.
UPDATE "Member" m
SET "birthdayMail" = true
FROM "Club" c
WHERE c."id" = m."clubId" AND c."birthdayMails";

-- AlterTable
ALTER TABLE "Club" DROP COLUMN "birthdayText";
