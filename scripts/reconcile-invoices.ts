import { Prisma } from "@prisma/client";
import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { prisma } from "@/lib/db/prisma";

async function report(tx: Prisma.TransactionClient) {
  return tx.$queryRaw<{ invoiceId: string; issue: string }[]>`
    SELECT COALESCE(i.id, t."invoiceId") AS "invoiceId", t.id AS "transactionId",
           i.total, t.amount, i.currency, t.currency AS "transactionCurrency",
           CASE WHEN i.id IS NULL THEN 'orphan'
                WHEN i.status <> 'PAID' THEN 'unpaid'
                WHEN t.id IS NULL THEN 'missing'
                WHEN i."paidAt" IS NULL THEN 'missing-payment-date'
                ELSE 'mismatch' END AS issue
      FROM "Invoice" i FULL JOIN "Transaction" t ON i.id = t."invoiceId"
     WHERE (i.id IS NULL AND t."invoiceId" IS NOT NULL)
        OR (i.status <> 'PAID' AND t.id IS NOT NULL)
        OR (i.status = 'PAID' AND (t.id IS NULL OR i."paidAt" IS NULL OR
            i.total <> t.amount OR i.currency <> t.currency OR t.type <> 'INCOME'))
     ORDER BY 1`;
}

async function main() {
  const { values } = parseArgs({ options: {
    "verified-invoice": { type: "string", multiple: true },
    snapshot: { type: "string" },
  } });
  const ids = [...new Set(values["verified-invoice"])];
  const snapshot = values.snapshot;
  if (ids.length) {
    if (!snapshot) throw new Error("Specify --snapshot FILE after checking payment records.");
    await prisma.$transaction(async tx => {
      const issues = await report(tx);
      const invoices = await tx.invoice.findMany({
        where: { id: { in: ids } }, include: { transactions: true },
      });
      if (invoices.length !== ids.length ||
          invoices.some(i => !issues.some(issue => issue.invoiceId === i.id))) {
        throw new Error("Select only existing invoices from the current discrepancy report.");
      }
      await writeFile(snapshot, JSON.stringify(invoices, null, 2), { flag: "wx", mode: 0o600 });
      for (const invoice of invoices) {
        const active = invoice.transactions.filter((t) => !t.voidedAt);
        if (invoice.status === "PAID" && active.length === 0 && invoice.paidAt) {
          await tx.transaction.create({
            data: {
              invoiceId: invoice.id,
              type: "INCOME",
              amount: invoice.total,
              currency: invoice.currency,
              category: "Pembayaran Invoice",
              description: `Pelunasan Invoice ${invoice.number}`,
              date: invoice.paidAt,
              paymentKey: `legacy-reconcile:${invoice.id}`,
            },
          });
        }
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
  console.log(JSON.stringify(await report(prisma), null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
