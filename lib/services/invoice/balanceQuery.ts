import { prisma } from "@/lib/db/prisma";
import { Balance, calculateBalance, minorToAmount, parseAmountToMinor } from "./balance";
import { formatWibDate } from "@/lib/services/finance/reportExport";

export interface EnrichedInvoiceBalance extends Balance {
  paidAmount: number;
  remainingAmount: number;
  overdue: boolean;
}

export async function getInvoiceBalances(
  ids: string[],
  now = new Date(),
): Promise<Map<string, EnrichedInvoiceBalance>> {
  const result = new Map<string, EnrichedInvoiceBalance>();
  if (ids.length === 0) return result;

  const [invoices, receipts] = await Promise.all([
    prisma.invoice.findMany({
      where: { id: { in: ids } },
      select: { id: true, total: true, currency: true, status: true, dueDate: true },
    }),
    prisma.transaction.findMany({
      where: {
        invoiceId: { in: ids },
        voidedAt: null,
        type: "INCOME",
      },
      select: { invoiceId: true, amount: true, currency: true },
    }),
  ]);

  const paidByInvoice = new Map<string, number>();
  const currencyByInvoice = new Map<string, string>();
  for (const inv of invoices) {
    currencyByInvoice.set(inv.id, inv.currency);
  }

  for (const r of receipts) {
    if (!r.invoiceId) continue;
    const invCurrency = currencyByInvoice.get(r.invoiceId) ?? r.currency;
    if (r.currency.toUpperCase() !== invCurrency.toUpperCase()) continue;
    const minor = parseAmountToMinor(r.amount, invCurrency);
    paidByInvoice.set(r.invoiceId, (paidByInvoice.get(r.invoiceId) ?? 0) + minor);
  }

  const todayWib = formatWibDate(now);
  for (const inv of invoices) {
    const totalMinor = parseAmountToMinor(inv.total, inv.currency);
    const paidMinor = Math.min(totalMinor, paidByInvoice.get(inv.id) ?? 0);
    const bal = calculateBalance(totalMinor, paidMinor);
    const overdue =
      bal.remainingMinor > 0 &&
      inv.status !== "DRAFT" &&
      formatWibDate(inv.dueDate) < todayWib;

    result.set(inv.id, {
      ...bal,
      paidAmount: minorToAmount(bal.paidMinor, inv.currency),
      remainingAmount: minorToAmount(bal.remainingMinor, inv.currency),
      overdue,
    });
  }

  return result;
}
