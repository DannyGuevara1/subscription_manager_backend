BEGIN;
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
 ADD COLUMN "verificationHash" TEXT,
 ADD COLUMN "verificationExpiresAt" TIMESTAMP(3),
 ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX "User_verificationHash_key" ON "User"("verificationHash");
CREATE TABLE "SubscriptionStatusHistory" (
 id SERIAL PRIMARY KEY,
 "subscriptionId" UUID NOT NULL REFERENCES "Subscription"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 status "StatusSubscription" NOT NULL,
 "changedAt" TIMESTAMP(3) NOT NULL,
 "closedPeriod" JSONB
);
CREATE INDEX "SubscriptionStatusHistory_subscriptionId_id_idx" ON "SubscriptionStatusHistory"("subscriptionId",id);
INSERT INTO "SubscriptionStatusHistory" ("subscriptionId",status,"changedAt")
 SELECT id,status,COALESCE("resumedAt","createdAt") FROM "Subscription" WHERE status='ACTIVE';
COMMIT;
