import { prisma } from "@/lib/db/prisma";
import {
  buildReportCsv,
  fromMinorUnits,
  getWibMonthRange,
  getWibParts,
  getWibYearRange,
  summarizeTransactions,
  toMinorUnits,
} from "./reportExport";

export {
  buildReportCsv,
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
        AND t."date" >= (${start}::timestamptz AT TIME ZONE 'UTC')
        AND t."date" < (${endExclusive}::timestamptz AT TIME ZONE 'UTC')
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

  // Client fields only feed the top client list below.
  const transactions = rawTransactions.map((row) => ({ ...row, invoiceClientId: undefined, invoiceClientName: undefined }));
  const summary = summarizeTransactions(transactions, normalizedCurrency);

  // A bounded report shows its own calendar year. "All time" has no single year, so it shows the last 12 months.
  const today = getWibParts(new Date());
  const isSingleYear = endExclusive.getTime() - start.getTime() <= 366 * 86_400_000;
  const firstMonth = isSingleYear ? getWibParts(start).year * 12 : today.year * 12 + today.month - 12;
  const monthlyMinor = Array.from({ length: 12 }, (_, i) => {
    const year = Math.floor((firstMonth + i) / 12);
    const label = MONTH_LABELS[(firstMonth + i) % 12];
    return { name: isSingleYear ? label : `${label} ${String(year).slice(2)}`, income: 0, expense: 0 };
  });

  const clientRevenueMinor: Record<string, { id: string; name: string; total: number }> = {};

  for (const t of rawTransactions) {
    const parts = getWibParts(new Date(t.date));
    const minor = toMinorUnits(t.amount, normalizedCurrency);
    const month = monthlyMinor[parts.year * 12 + parts.month - 1 - firstMonth];
    if (month) month[t.type === "INCOME" ? "income" : "expense"] += minor;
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
