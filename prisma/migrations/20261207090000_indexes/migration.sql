-- CreateIndex
CREATE INDEX "AuditCheck_transactionId_idx" ON "AuditCheck"("transactionId");

-- CreateIndex
CREATE INDEX "Document_clubId_createdAt_idx" ON "Document"("clubId", "createdAt");

-- CreateIndex
CREATE INDEX "EmailLog_clubId_sentAt_idx" ON "EmailLog"("clubId", "sentAt");

-- CreateIndex
CREATE INDEX "EmailTemplate_clubId_idx" ON "EmailTemplate"("clubId");

-- CreateIndex
CREATE INDEX "License_clubId_createdAt_idx" ON "License"("clubId", "createdAt");

-- CreateIndex
CREATE INDEX "Note_clubId_createdAt_idx" ON "Note"("clubId", "createdAt");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Token_userId_idx" ON "Token"("userId");

-- CreateIndex
CREATE INDEX "Token_expiresAt_idx" ON "Token"("expiresAt");

