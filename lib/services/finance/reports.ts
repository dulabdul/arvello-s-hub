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
  const [rawTransactions, pendingRows] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        id: string;
        type: "INCOME" | "EXPENSE";
        amount: number;
        currency: string;
        category: string;
        description: string | null;
        date: Date;
        invoiceId: string | null;
        paymentKey: string | null;
        voidedAt: Date | null;
        voidReason: string | null;
        paymentNote: string | null;
        createdAt: Date;
        updatedAt: Date;
        invoiceClientId: string | null;
        invoiceClientName: string | null;
      }>
    >`
      SELECT
        t."id", t."type", t."amount", t."currency", t."category", t."description",
        t."date", t."invoiceId", t."paymentKey", t."voidedAt", t."voidReason",
        t."paymentNote", t."createdAt", t."updatedAt",
        i."clientId" AS "invoiceClientId",
        c."name" AS "invoiceClientName"
      FROM "Transaction" t
      LEFT JOIN "Invoice" i ON i."id" = t."invoiceId"
      LEFT JOIN "Client" c ON c."id" = i."clientId"
      WHERE t."currency" = ${normalizedCurrency}
        AND t."voidedAt" IS NULL
        AND t."date" >= ${start}
        AND t."date" < ${endExclusive}
      ORDER BY t."date" DESC
    `,
    prisma.$queryRaw<Array<{ pending: number }>>`
      WITH inv_paid AS (
        SELECT "invoiceId", UPPER("currency") AS curr, COALESCE(SUM("amount"), 0)::double precision AS paid
        FROM "Transaction"
        WHERE "invoiceId" IS NOT NULL AND "voidedAt" IS NULL AND "type" = 'INCOME'
        GROUP BY "invoiceId", UPPER("currency")
      )
      SELECT COALESCE(SUM(GREATEST(0, inv."total" - COALESCE(p.paid, 0))), 0)::double precision AS pending
      FROM "Invoice" inv
      LEFT JOIN inv_paid p ON p."invoiceId" = inv."id" AND p.curr = UPPER(inv."currency")
      WHERE inv."currency" = ${normalizedCurrency}
        AND inv."status" IN ('UNPAID', 'SENT', 'OVERDUE')
    `,
  ]);

  const transactions = rawTransactions.map(({ invoiceClientId: _cid, invoiceClientName: _cname, ...t }) => t);
  const summary = summarizeTransactions(transactions, normalizedCurrency);

  const reportYear = getWibParts(start).year;
  const monthlyMinor = Array.from({ length: 12 }, (_, i) => ({
    name: MONTH_LABELS[i],
    income: 0,
    expense: 0,
  }));

  const clientRevenueMinor: Record<string, { id: string; name: string; total: number }> = {};

  for (const t of rawTransactions) {
    const parts = getWibParts(new Date(t.date));
    const minor = toMinorUnits(t.amount, normalizedCurrency);
    if (parts.year === reportYear) {
      const idx = parts.month - 1;
      if (t.type === "INCOME") {
        monthlyMinor[idx].income += minor;
      } else {
        monthlyMinor[idx].expense += minor;
      }
    }
    if (t.type === "INCOME" && t.invoiceId && t.invoiceClientId && t.invoiceClientName) {
      const clientId = t.invoiceClientId;
      if (!clientRevenueMinor[clientId]) {
        clientRevenueMinor[clientId] = {
          id: clientId,
          name: t.invoiceClientName,
          total: 0,
        };
      }
      clientRevenueMinor[clientId].total += minor;
    }
  }

  const monthlyData = monthlyMinor.map((m) => ({
    name: m.name,
    income: fromMinorUnits(m.income, normalizedCurrency),
    expense: fromMinorUnits(m.expense, normalizedCurrency),
  }));

  const pendingReceivables =
    normalizedCurrency === "IDR"
      ? Math.round(Number(pendingRows[0]?.pending ?? 0))
      : Math.round(Number(pendingRows[0]?.pending ?? 0) * 100) / 100;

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
    pendingReceivables,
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
