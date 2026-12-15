import { prisma } from "@/lib/db/prisma";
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
  const [transactions, pendingInvoices, paidInvoices] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        currency: normalizedCurrency,
        date: { gte: start, lt: endExclusive },
      },
      orderBy: { date: "desc" },
    }),
    prisma.invoice.findMany({
      where: {
        currency: normalizedCurrency,
        status: { in: ["UNPAID", "SENT", "OVERDUE"] },
      },
      select: { total: true },
    }),
    prisma.invoice.findMany({
      where: {
        currency: normalizedCurrency,
        status: "PAID",
        paidAt: { gte: start, lt: endExclusive },
      },
      select: {
        clientId: true,
        total: true,
        client: { select: { name: true } },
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

  const pendingMinor = pendingInvoices.reduce(
    (sum, inv) => sum + toMinorUnits(inv.total, normalizedCurrency),
    0,
  );

  const clientRevenueMinor: Record<string, { id: string; name: string; total: number }> = {};
  for (const inv of paidInvoices) {
    if (!clientRevenueMinor[inv.clientId]) {
      clientRevenueMinor[inv.clientId] = {
        id: inv.clientId,
        name: inv.client.name,
        total: 0,
      };
    }
    clientRevenueMinor[inv.clientId].total += toMinorUnits(inv.total, normalizedCurrency);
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
