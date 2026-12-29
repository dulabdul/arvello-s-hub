import { wibDate } from "@/lib/dates";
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

const monthIndex = (date: Date) => {
  const { year, month } = getWibParts(date);
  return year * 12 + month - 1;
};

/**
 * The months of a period, at most the last 12. A shorter period also gets the months before it,
 * up to 6 in total, so one month never stands alone in the chart.
 */
async function getMonthlySeries(start: Date, endExclusive: Date, currency: string) {
  const firstInPeriod = monthIndex(start);
  const lastInPeriod = monthIndex(new Date(endExclusive.getTime() - 1));
  const current = monthIndex(new Date());
  const last = firstInPeriod > current ? lastInPeriod : Math.min(lastInPeriod, current);
  const first = Math.min(Math.max(firstInPeriod, last - 11), last - 5);

  const totals = await prisma.$queryRaw<Array<{ month: string; type: "INCOME" | "EXPENSE"; total: number }>>`
    SELECT to_char("date" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM') AS month,
           "type"::text AS type, SUM("amount")::double precision AS total
      FROM "Transaction"
     WHERE "currency" = ${currency}
       AND "voidedAt" IS NULL
       AND "date" >= (${getWibMonthRange(Math.floor(first / 12), (first % 12) + 1).start}::timestamptz AT TIME ZONE 'UTC')
       AND "date" < (${getWibMonthRange(Math.floor(last / 12), (last % 12) + 1).endExclusive}::timestamptz AT TIME ZONE 'UTC')
     GROUP BY 1, 2`;
  const amount = (month: string, type: "INCOME" | "EXPENSE") =>
    fromMinorUnits(toMinorUnits(totals.find((row) => row.month === month && row.type === type)?.total ?? 0, currency), currency);

  const crossesYears = Math.floor(first / 12) !== Math.floor(last / 12);
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const index = first + i;
    const year = Math.floor(index / 12);
    const month = `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
    const name = MONTH_LABELS[index % 12];
    return {
      name: crossesYears ? `${name} ${String(year).slice(2)}` : name,
      month,
      income: amount(month, "INCOME"),
      expense: amount(month, "EXPENSE"),
      inPeriod: index >= firstInPeriod && index <= lastInPeriod,
    };
  });
}

export async function getPeriodReport(
  start: Date,
  endExclusive: Date,
  currency = "IDR",
) {
  const normalizedCurrency = currency.toUpperCase();
  const [rawTransactions, pendingRows, monthlyData] = await Promise.all([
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
    getMonthlySeries(start, endExclusive, normalizedCurrency),
  ]);

  // Client fields only feed the top client list below.
  const transactions = rawTransactions.map((row) => ({ ...row, invoiceClientId: undefined, invoiceClientName: undefined }));
  const summary = summarizeTransactions(transactions, normalizedCurrency);

  // The chart shows whole months. A report counts only what falls inside its own dates.
  const periodMonths = monthlyData.filter(({ inPeriod }) => inPeriod).map(({ name, month }) => {
    const rows = transactions.filter(({ date }) => wibDate(date).startsWith(month));
    const { totalIncome, totalExpense } = summarizeTransactions(rows, normalizedCurrency);
    return { name, income: totalIncome, expense: totalExpense };
  });

  const clientRevenueMinor: Record<string, { id: string; name: string; total: number }> = {};

  for (const t of rawTransactions) {
    const minor = toMinorUnits(t.amount, normalizedCurrency);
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
    periodMonths,
    pendingReceivables,
    topClients,
  };
}

/** Net result only, for comparing a period with the one before it. */
export async function getNetProfit(start: Date, endExclusive: Date, currency: string): Promise<number> {
  const totals = await prisma.transaction.groupBy({
    by: ["type"],
    where: { currency, voidedAt: null, date: { gte: start, lt: endExclusive } },
    _sum: { amount: true },
  });
  const minor = totals.reduce((sum, row) => {
    const amount = toMinorUnits(row._sum.amount ?? 0, currency);
    return row.type === "INCOME" ? sum + amount : sum - amount;
  }, 0);
  return fromMinorUnits(minor, currency);
}
