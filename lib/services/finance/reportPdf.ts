import type { BusinessProfile } from "@/lib/business";
import { formatDate } from "@/lib/dates";
import { ArvelloDocument, CONTENT_WIDTH, MARGIN, PDF_COLOR } from "@/lib/pdf/document";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { formatWibDate, summarizeTransactions, type ReportExportSummary } from "./reportExport";

export type ReportPdfInput = ReportExportSummary & {
  title: string;
  periodLabel: string;
  monthlyData?: { name: string; income: number; expense: number }[];
  pendingReceivables?: number;
  topClients?: { name: string; total: number }[];
  business?: BusinessProfile;
};

function drawMonthlyChart(pdf: ArvelloDocument, months: NonNullable<ReportPdfInput["monthlyData"]>, currency: string) {
  const height = 110;
  pdf.heading("Uang masuk dan keluar per bulan", height + 40);
  const peak = Math.max(...months.flatMap((month) => [month.income, month.expense]));
  const slot = CONTENT_WIDTH / months.length;
  const bar = Math.min(16, slot / 3);
  const base = pdf.y + height;

  pdf.text(`Tertinggi ${formatCurrency(peak, currency)}`, MARGIN + CONTENT_WIDTH, pdf.y - 16, {
    size: 8,
    color: PDF_COLOR.muted,
    align: "right",
  });
  months.forEach((month, index) => {
    const x = MARGIN + index * slot + (slot - bar * 2 - 2) / 2;
    const series = [
      { value: month.income, color: PDF_COLOR.cobalt },
      { value: month.expense, color: PDF_COLOR.soft },
    ];
    series.forEach(({ value, color }, seriesIndex) => {
      const barHeight = peak ? (value / peak) * (height - 8) : 0;
      pdf.doc.setFillColor(color[0], color[1], color[2]);
      if (barHeight > 0) pdf.doc.rect(x + seriesIndex * (bar + 2), base - barHeight, bar, barHeight, "F");
    });
    pdf.text(month.name, MARGIN + index * slot + slot / 2 - 8, base + 13, { size: 7.5, color: PDF_COLOR.muted });
  });
  pdf.y = base;
  pdf.rule();
  pdf.y += 28;
  for (const [index, legend] of [
    { label: "Masuk", color: PDF_COLOR.cobalt },
    { label: "Keluar", color: PDF_COLOR.soft },
  ].entries()) {
    const x = MARGIN + index * 70;
    pdf.doc.setFillColor(legend.color[0], legend.color[1], legend.color[2]);
    pdf.doc.rect(x, pdf.y - 7, 8, 8, "F");
    pdf.text(legend.label, x + 13, pdf.y, { size: 8.5, color: PDF_COLOR.muted });
  }
  pdf.y += 28;
}

function drawBreakdown(
  pdf: ArvelloDocument,
  title: string,
  rows: { name: string; value: number }[],
  currency: string,
) {
  if (rows.length === 0) return;
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  pdf.heading(title, 50);
  for (const row of [...rows].sort((a, b) => b.value - a.value)) {
    pdf.ensure(30);
    const share = total ? row.value / total : 0;
    const used = pdf.text(row.name, MARGIN, pdf.y + 10, { width: 270 });
    pdf.text(`${Math.round(share * 100)}%`, MARGIN + 340, pdf.y + 10, { color: PDF_COLOR.muted, align: "right" });
    pdf.text(formatCurrency(row.value, currency), MARGIN + CONTENT_WIDTH, pdf.y + 10, { role: "strong", align: "right" });
    pdf.y += used + 4;
    pdf.doc.setFillColor(...PDF_COLOR.tint);
    pdf.doc.rect(MARGIN, pdf.y, CONTENT_WIDTH, 3, "F");
    pdf.doc.setFillColor(...PDF_COLOR.cobalt);
    if (share > 0) pdf.doc.rect(MARGIN, pdf.y, CONTENT_WIDTH * share, 3, "F");
    pdf.y += 13;
  }
  pdf.y += 14;
}

export function buildReportPdfBytes(input: ReportPdfInput): Uint8Array {
  const { currency, transactions } = input;
  const money = (amount: number) => formatCurrency(amount, currency);
  const pdf = new ArvelloDocument(input.title, input.periodLabel, input.business);

  pdf.header({
    title: input.title,
    subtitle: input.periodLabel,
    meta: [
      { label: "Mata uang", value: currency },
      { label: "Transaksi", value: `${transactions.length}` },
      { label: "Dicetak", value: formatDate(new Date(), "long") },
    ],
  });

  const right = MARGIN + CONTENT_WIDTH;
  pdf.text(input.netProfit < 0 ? "Rugi bersih" : "Laba bersih", MARGIN, pdf.y, { size: 8.5, color: PDF_COLOR.muted });
  pdf.text(money(input.netProfit), MARGIN, pdf.y + 32, { role: "display", size: 30, color: PDF_COLOR.cobalt, width: 300 });
  const facts = [
    { label: "Uang masuk", value: money(input.totalIncome) },
    { label: "Uang keluar", value: money(input.totalExpense) },
    ...(input.pendingReceivables ? [{ label: "Belum dibayar klien saat ini", value: money(input.pendingReceivables) }] : []),
  ];
  facts.forEach(({ label, value }, index) => {
    const y = pdf.y + index * 18;
    pdf.text(label, right - 210, y, { color: PDF_COLOR.muted, width: 140 });
    pdf.text(value, right, y, { role: "strong", align: "right" });
  });
  pdf.y += 72;

  if (transactions.length === 0) {
    pdf.paragraph("Tidak ada transaksi pada periode ini.");
    return new Uint8Array(pdf.finish().output("arraybuffer"));
  }

  const activeMonths = input.monthlyData?.filter((month) => month.income > 0 || month.expense > 0) ?? [];
  if (input.monthlyData && activeMonths.length > 1) drawMonthlyChart(pdf, input.monthlyData, currency);

  const { incomeByCategory, expenseByCategory } = summarizeTransactions(transactions, currency);
  drawBreakdown(pdf, "Sumber uang masuk", incomeByCategory, currency);
  drawBreakdown(pdf, "Penggunaan uang keluar", expenseByCategory, currency);
  drawBreakdown(
    pdf,
    "Klien dengan pembayaran terbesar",
    (input.topClients ?? []).map((client) => ({ name: client.name, value: client.total })),
    currency,
  );

  pdf.heading("Daftar transaksi", 70);
  pdf.table(
    [
      { label: "Tanggal", width: 70 },
      { label: "Kategori", width: 105 },
      { label: "Keterangan", width: 144 },
      { label: "Masuk", width: 90, align: "right" },
      { label: "Keluar", width: 90.28, align: "right" },
    ],
    transactions.map((transaction) => [
      { text: formatDate(formatWibDate(transaction.date)) },
      { text: transaction.category },
      { text: transaction.description || "" },
      { text: transaction.type === "INCOME" ? money(transaction.amount) : "", role: "strong" as const },
      { text: transaction.type === "EXPENSE" ? money(transaction.amount) : "" },
    ]),
  );
  pdf.totals([
    { label: "Total masuk", value: money(input.totalIncome) },
    { label: "Total keluar", value: `-${money(input.totalExpense)}` },
    { label: input.netProfit < 0 ? "Rugi bersih" : "Laba bersih", value: money(input.netProfit), emphasis: true },
  ]);
  return new Uint8Array(pdf.finish().output("arraybuffer"));
}
