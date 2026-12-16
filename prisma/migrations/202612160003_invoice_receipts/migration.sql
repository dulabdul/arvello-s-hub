-- Verify no ambiguous legacy invoice-linked transactions exist before relaxing unique constraint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Transaction"
    WHERE "invoiceId" IS NOT NULL
    GROUP BY "invoiceId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Ambiguous legacy data: multiple transactions linked to a single invoiceId';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Transaction" t
    JOIN "Invoice" i ON i.id = t."invoiceId"
    WHERE t.type <> 'INCOME'
       OR t.amount <= 0
       OR UPPER(t.currency) <> UPPER(i.currency)
  ) THEN
    RAISE EXCEPTION 'Ambiguous legacy data: invoice-linked transaction has invalid type, non-positive amount, or currency mismatch';
  END IF;
END $$;

-- Drop legacy 1:1 unique index on Transaction.invoiceId
DROP INDEX IF EXISTS "Transaction_invoiceId_key";

-- Add receipt tracking & void audit columns
ALTER TABLE "Transaction"
  ADD COLUMN IF NOT EXISTS "paymentKey" TEXT,
  ADD COLUMN IF NOT EXISTS "voidedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "voidReason" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentNote" TEXT;

-- Backfill paymentKey for valid historical invoice receipts
UPDATE "Transaction"
SET "paymentKey" = 'legacy:' || id
WHERE "invoiceId" IS NOT NULL AND "paymentKey" IS NULL;

-- Enforce receipt invariants
ALTER TABLE "Transaction"
  DROP CONSTRAINT IF EXISTS "Transaction_invoice_receipt_check",
  ADD CONSTRAINT "Transaction_invoice_receipt_check"
    CHECK ("invoiceId" IS NULL OR (type = 'INCOME' AND amount > 0));

ALTER TABLE "Transaction"
  DROP CONSTRAINT IF EXISTS "Transaction_void_reason_check",
  ADD CONSTRAINT "Transaction_void_reason_check"
    CHECK ("voidedAt" IS NULL OR ("voidReason" IS NOT NULL AND length(btrim("voidReason")) > 0));

-- Create new indexes
CREATE UNIQUE INDEX IF NOT EXISTS "Transaction_paymentKey_key" ON "Transaction"("paymentKey");
CREATE INDEX IF NOT EXISTS "Transaction_invoiceId_voidedAt_date_idx" ON "Transaction"("invoiceId", "voidedAt", "date");

-- Change financial history foreign keys from CASCADE to RESTRICT
ALTER TABLE "Project" DROP CONSTRAINT IF EXISTS "Project_clientId_fkey";
ALTER TABLE "Project"
  ADD CONSTRAINT "Project_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Invoice" DROP CONSTRAINT IF EXISTS "Invoice_projectId_fkey";
ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Invoice" DROP CONSTRAINT IF EXISTS "Invoice_clientId_fkey";
ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Transaction" DROP CONSTRAINT IF EXISTS "Transaction_invoiceId_fkey";
ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
