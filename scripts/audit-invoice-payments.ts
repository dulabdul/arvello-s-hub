import { PrismaClient } from "@prisma/client";
import { parseAmountToMinor } from "../lib/services/invoice/balance";

export interface AuditFinding {
  category:
    | "TOTAL_MISMATCH"
    | "DATE_MISMATCH"
    | "STATUS_MISMATCH"
    | "CURRENCY_MISMATCH"
    | "DUPLICATE_RECEIPT"
    | "SUSPECTED_MANUAL_DP";
  invoiceId?: string;
  invoiceNumber?: string;
  transactionId?: string;
  detail: string;
}

export async function auditInvoicePayments(db: PrismaClient) {
  const findings: AuditFinding[] = [];

  const invoices = await db.invoice.findMany({
    include: {
      transactions: {
        orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      },
    },
  });

  for (const inv of invoices) {
    const active = inv.transactions.filter((t) => !t.voidedAt);
    const totalMinor = parseAmountToMinor(inv.total, inv.currency);
    let paidMinor = 0;

    for (const t of active) {
      if (t.currency.toUpperCase() !== inv.currency.toUpperCase()) {
        findings.push({
          category: "CURRENCY_MISMATCH",
          invoiceId: inv.id,
          invoiceNumber: inv.number,
          transactionId: t.id,
          detail: `Transaction currency ${t.currency} differs from invoice currency ${inv.currency}`,
        });
      } else {
        paidMinor += parseAmountToMinor(t.amount, inv.currency);
      }
    }

    if (inv.status === "PAID") {
      if (!inv.paidAt) {
        findings.push({
          category: "DATE_MISMATCH",
          invoiceId: inv.id,
          invoiceNumber: inv.number,
          detail: "PAID invoice is missing paidAt",
        });
      }
      if (paidMinor !== totalMinor) {
        findings.push({
          category: "TOTAL_MISMATCH",
          invoiceId: inv.id,
          invoiceNumber: inv.number,
          detail: `PAID invoice totalMinor=${totalMinor} but active receipts=${paidMinor}`,
        });
      }
    } else if (inv.status === "DRAFT" && active.length > 0) {
      findings.push({
        category: "STATUS_MISMATCH",
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        detail: "DRAFT invoice has active payment receipts",
      });
    } else if (paidMinor >= totalMinor && totalMinor > 0) {
      findings.push({
        category: "STATUS_MISMATCH",
        invoiceId: inv.id,
        invoiceNumber: inv.number,
        detail: `Invoice status is ${inv.status} despite full payment (${paidMinor}/${totalMinor})`,
      });
    }
  }

  const manualIncome = await db.transaction.findMany({
    where: {
      invoiceId: null,
      type: "INCOME",
      voidedAt: null,
    },
    select: { id: true, description: true, category: true, amount: true, currency: true, date: true },
  });

  for (const m of manualIncome) {
    const text = `${m.category} ${m.description ?? ""}`.toLowerCase();
    if (/\b(dp|down\s*payment|cicilan|termin|inv-|pelunasan)\b/i.test(text)) {
      findings.push({
        category: "SUSPECTED_MANUAL_DP",
        transactionId: m.id,
        detail: `Manual INCOME (${m.currency} ${m.amount}) may represent an invoice receipt; requires owner review`,
      });
    }
  }

  return {
    checkedInvoices: invoices.length,
    checkedManualIncome: manualIncome.length,
    findings,
  };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  auditInvoicePayments(prisma)
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      process.exit(report.findings.some((f) => f.category !== "SUSPECTED_MANUAL_DP") ? 1 : 0);
    })
    .finally(() => prisma.$disconnect());
}
