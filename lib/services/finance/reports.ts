import { prisma } from "@/lib/db/prisma";
import { getInvoiceBalances } from "@/lib/services/invoice/balanceQuery";
import {
  buildReportCsv,
  buildReportPdfBytes,
  fromMinorUnits,
  getWibMonthRange,
  getWibParts,
  getWibYearRange,
  summarizeTransactions,
  toMinorUnits,
} from "./reportExport";

export {
  buildReportCsv,
  buildReportPdfBytes,
  getWibMonthRange,
  getWibParts,
  getWibYearRange,
  summarizeTransactions,
};

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

export async function getPeriodReport(
  start: Date,
  endExclusive: Date,
  currency = "IDR",
) {
  const normalizedCurrency = currency.toUpperCase();
  const [transactions, openInvoices, receiptIncomeWithClient] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        currency: normalizedCurrency,
        voidedAt: null,
        date: { gte: start, lt: endExclusive },
      },
      orderBy: { date: "desc" },
    }),
    prisma.invoice.findMany({
      where: {
        currency: normalizedCurrency,
        status: { in: ["UNPAID", "SENT", "OVERDUE"] },
      },
      select: { id: true },
    }),
    prisma.transaction.findMany({
      where: {
        currency: normalizedCurrency,
        type: "INCOME",
        voidedAt: null,
        invoiceId: { not: null },
        date: { gte: start, lt: endExclusive },
      },
      select: {
        amount: true,
        invoice: {
          select: {
            clientId: true,
            client: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  const summary = summarizeTransactions(transactions, normalizedCurrency);

  const reportYear = getWibParts(start).year;
  const monthlyMinor = Array.from({ length: 12 }, (_, i) => ({
    name: MONTH_LABELS[i],
    income: 0,
    expense: 0,
  }));

  for (const t of transactions) {
    const parts = getWibParts(new Date(t.date));
    if (parts.year === reportYear) {
      const idx = parts.month - 1;
      const minor = toMinorUnits(t.amount, normalizedCurrency);
      if (t.type === "INCOME") {
        monthlyMinor[idx].income += minor;
      } else {
        monthlyMinor[idx].expense += minor;
      }
    }
  }

  const monthlyData = monthlyMinor.map((m) => ({
    name: m.name,
    income: fromMinorUnits(m.income, normalizedCurrency),
    expense: fromMinorUnits(m.expense, normalizedCurrency),
  }));

  const balances = await getInvoiceBalances(openInvoices.map((i) => i.id));
  let pendingMinor = 0;
  for (const inv of openInvoices) {
    pendingMinor += balances.get(inv.id)?.remainingMinor ?? 0;
  }

  const clientRevenueMinor: Record<string, { id: string; name: string; total: number }> = {};
  for (const r of receiptIncomeWithClient) {
    const client = r.invoice?.client;
    const clientId = r.invoice?.clientId;
    if (!client || !clientId) continue;
    if (!clientRevenueMinor[clientId]) {
      clientRevenueMinor[clientId] = {
        id: clientId,
        name: client.name,
        total: 0,
      };
    }
    clientRevenueMinor[clientId].total += toMinorUnits(r.amount, normalizedCurrency);
  }

  const topClients = Object.values(clientRevenueMinor)
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)
    .map((c) => ({
      ...c,
      total: fromMinorUnits(c.total, normalizedCurrency),
    }));

  return {
    currency: normalizedCurrency,
    start,
    endExclusive,
    transactions,
    ...summary,
    monthlyData,
    pendingReceivables: fromMinorUnits(pendingMinor, normalizedCurrency),
    topClients,
  };
}

export async function getFinancialSummary(
  startDate?: Date,
  endDate?: Date,
  currency = "IDR",
) {
  const start = startDate ?? new Date(Date.UTC(2000, 0, 1, -7, 0, 0, 0));
  const endExclusive = endDate
    ? new Date(endDate.getTime() + 1)
    : new Date(Date.UTC(2100, 0, 1, -7, 0, 0, 0));
  return getPeriodReport(start, endExclusive, currency);
}
