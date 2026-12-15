import { jsPDF } from "jspdf";
import { formatCurrency } from "@/lib/services/invoice/calculator";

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

export type ReportPdfInput = ReportExportSummary & {
  title: string;
  periodLabel: string;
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

export function buildReportPdfBytes(input: ReportPdfInput): Uint8Array {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  let y = 48;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(input.title, margin, y);
  y += 20;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Periode: ${input.periodLabel}  |  Mata Uang: ${input.currency}`, margin, y);
  y += 22;

  doc.setFont("helvetica", "bold");
  doc.text(`Pemasukan: ${formatCurrency(input.totalIncome, input.currency)}`, margin, y);
  doc.text(`Pengeluaran: ${formatCurrency(input.totalExpense, input.currency)}`, margin + 175, y);
  doc.text(`Saldo Bersih: ${formatCurrency(input.netProfit, input.currency)}`, margin + 360, y);
  y += 24;

  const drawTableHeader = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("Tanggal", margin, y);
    doc.text("Kategori", margin + 70, y);
    doc.text("Keterangan", margin + 170, y);
    doc.text("Tipe", margin + 370, y);
    doc.text("Nominal", pageWidth - margin, y, { align: "right" });
    y += 6;
    doc.line(margin, y, pageWidth - margin, y);
    y += 14;
    doc.setFont("helvetica", "normal");
  };

  drawTableHeader();

  if (input.transactions.length === 0) {
    doc.text("Tidak ada transaksi pada periode ini.", margin, y);
  } else {
    for (const trx of input.transactions) {
      const descLines = doc.splitTextToSize(trx.description || "-", 190) as string[];
      const rowHeight = Math.max(14, descLines.length * 11 + 4);
      if (y + rowHeight > pageHeight - margin) {
        doc.addPage();
        y = 48;
        drawTableHeader();
      }
      doc.text(formatWibDate(trx.date), margin, y);
      doc.text(doc.splitTextToSize(trx.category, 92)[0] ?? "", margin + 70, y);
      doc.text(descLines, margin + 170, y);
      doc.text(trx.type, margin + 370, y);
      const formatted = `${trx.type === "EXPENSE" ? "-" : ""}${formatCurrency(trx.amount, trx.currency || input.currency)}`;
      doc.text(formatted, pageWidth - margin, y, { align: "right" });
      y += rowHeight;
    }
  }

  return new Uint8Array(doc.output("arraybuffer"));
}
