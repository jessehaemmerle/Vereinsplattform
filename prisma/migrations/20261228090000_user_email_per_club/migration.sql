-- The e-mail address of a login is now unique within a club instead of across the platform:
-- the same person can be treasurer in one club and admin in another, with a login of their own in each.

-- DropIndex
DROP INDEX "User_clubId_idx";

-- DropIndex
DROP INDEX "User_email_key";

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_clubId_email_key" ON "User"("clubId", "email");

-- Logins without a club (platform admins): NULLs do not collide in the index above, so they get their own.
CREATE UNIQUE INDEX "User_email_platform_key" ON "User"("email") WHERE "clubId" IS NULL;
