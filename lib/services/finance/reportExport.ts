export type ReportTransactionRow = {
  id?: string;
  date: Date | string;
  category: string;
  description?: string | null;
  type: "INCOME" | "EXPENSE";
  amount: number;
  currency: string;
};

export type ReportExportSummary = {
  currency: string;
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  transactions: ReportTransactionRow[];
};

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getWibParts(date: Date) {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1, // 1..12
    day: shifted.getUTCDate(),
  };
}

export function getWibMonthRange(year: number, month1To12: number) {
  return {
    start: new Date(Date.UTC(year, month1To12 - 1, 1, -7, 0, 0, 0)),
    endExclusive: new Date(Date.UTC(year, month1To12, 1, -7, 0, 0, 0)),
  };
}

export function getWibYearRange(year: number) {
  return {
    start: new Date(Date.UTC(year, 0, 1, -7, 0, 0, 0)),
    endExclusive: new Date(Date.UTC(year + 1, 0, 1, -7, 0, 0, 0)),
  };
}

export function formatWibDate(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const { year, month, day } = getWibParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function currencyDecimals(currency: string): number {
  return currency.toUpperCase() === "IDR" ? 0 : 2;
}

export function toMinorUnits(amount: number, currency: string): number {
  const factor = 10 ** currencyDecimals(currency);
  return Math.round(amount * factor);
}

export function fromMinorUnits(minor: number, currency: string): number {
  const factor = 10 ** currencyDecimals(currency);
  return minor / factor;
}

export function summarizeTransactions(
  transactions: Pick<ReportTransactionRow, "type" | "amount" | "category">[],
  currency: string,
) {
  let incomeMinor = 0;
  let expenseMinor = 0;
  const incomeCategoryMinor: Record<string, number> = {};
  const expenseCategoryMinor: Record<string, number> = {};

  for (const t of transactions) {
    const minor = toMinorUnits(t.amount, currency);
    if (t.type === "INCOME") {
      incomeMinor += minor;
      incomeCategoryMinor[t.category] = (incomeCategoryMinor[t.category] ?? 0) + minor;
    } else {
      expenseMinor += minor;
      expenseCategoryMinor[t.category] = (expenseCategoryMinor[t.category] ?? 0) + minor;
    }
  }

  return {
    totalIncome: fromMinorUnits(incomeMinor, currency),
    totalExpense: fromMinorUnits(expenseMinor, currency),
    netProfit: fromMinorUnits(incomeMinor - expenseMinor, currency),
    incomeByCategory: Object.entries(incomeCategoryMinor).map(([name, value]) => ({
      name,
      value: fromMinorUnits(value, currency),
    })),
    expenseByCategory: Object.entries(expenseCategoryMinor).map(([name, value]) => ({
      name,
      value: fromMinorUnits(value, currency),
    })),
  };
}

function escapeCsvCell(raw: string): string {
  const trimmedStart = raw.replace(/^[\t\r\n ]+/, "");
  const safe = /^[=+\-@]/.test(trimmedStart) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildReportCsv(report: ReportExportSummary): string {
  const header = ["TANGGAL_WIB", "MATA_UANG", "KATEGORI", "KETERANGAN", "TIPE", "NOMINAL"].join(",");
  const rows = report.transactions.map((trx) => {
    const date = formatWibDate(trx.date);
    const signedAmount = trx.type === "EXPENSE" ? -Math.abs(trx.amount) : Math.abs(trx.amount);
    return [
      escapeCsvCell(date),
      escapeCsvCell(trx.currency || report.currency),
      escapeCsvCell(trx.category),
      escapeCsvCell(trx.description ?? ""),
      escapeCsvCell(trx.type),
      escapeCsvCell(String(signedAmount)),
    ].join(",");
  });
  return [header, ...rows].join("\n");
}
