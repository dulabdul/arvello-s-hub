BEGIN;
-- AlterEnum
ALTER TYPE "DomainStatus" ADD VALUE IF NOT EXISTS 'MOVED';

-- AlterTable
ALTER TABLE "Client" ALTER COLUMN "email" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Domain" ADD COLUMN IF NOT EXISTS     "expiresAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS     "registrar" TEXT,
ALTER COLUMN "projectId" DROP NOT NULL;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DomainReminderLog" (
    "id" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DomainReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DomainReminderLog_domainId_idx" ON "DomainReminderLog"("domainId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DomainReminderLog_domainId_threshold_expiresAt_key" ON "DomainReminderLog"("domainId", "threshold", "expiresAt");

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Transaction"'::regclass AND conname = 'Transaction_invoiceId_fkey') THEN
    ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"Domain"'::regclass AND conname = 'Domain_projectId_fkey') THEN
    ALTER TABLE "Domain" ADD CONSTRAINT "Domain_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid = '"DomainReminderLog"'::regclass AND conname = 'DomainReminderLog_domainId_fkey') THEN
    ALTER TABLE "DomainReminderLog" ADD CONSTRAINT "DomainReminderLog_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
COMMIT;
