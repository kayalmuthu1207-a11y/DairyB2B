CREATE TABLE "StoredFile" ("key" TEXT PRIMARY KEY, "data" BYTEA NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE "UploadSession" ("id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "fileName" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "byteSize" INTEGER NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL);
CREATE INDEX "UploadSession_userId_expiresAt_idx" ON "UploadSession"("userId", "expiresAt");
CREATE INDEX "UploadSession_expiresAt_idx" ON "UploadSession"("expiresAt");
CREATE TABLE "UploadPart" ("sessionId" TEXT NOT NULL REFERENCES "UploadSession"("id") ON DELETE CASCADE, "index" INTEGER NOT NULL, "data" BYTEA NOT NULL, PRIMARY KEY ("sessionId", "index"));
CREATE TABLE "AuthRateBucket" ("key" TEXT PRIMARY KEY, "count" INTEGER NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL);
CREATE INDEX "AuthRateBucket_expiresAt_idx" ON "AuthRateBucket"("expiresAt");
