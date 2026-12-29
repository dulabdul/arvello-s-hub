import test from "node:test";
import assert from "node:assert/strict";
import {
  getWibMonthRange,
  getWibYearRange,
  summarizeTransactions,
  buildReportCsv,
} from "../lib/services/finance/reports";
import { buildReportPdfBytes } from "../lib/services/finance/reportPdf";

test("WIB month and year boundaries convert accurately to UTC", () => {
  const dec2026 = getWibMonthRange(2026, 12);
  assert.equal(dec2026.start.toISOString(), "2026-11-30T17:00:00.000Z");
  assert.equal(dec2026.endExclusive.toISOString(), "2026-12-31T17:00:00.000Z");

  const year2026 = getWibYearRange(2026);
  assert.equal(year2026.start.toISOString(), "2025-12-31T17:00:00.000Z");
  assert.equal(year2026.endExclusive.toISOString(), "2026-12-31T17:00:00.000Z");
});

test("summarizeTransactions separates currencies and uses exact decimal math", () => {
  const sample = [
    { type: "INCOME" as const, amount: 125000, currency: "IDR", category: "Invoice", date: new Date("2026-12-31T16:59:59.000Z") },
    { type: "EXPENSE" as const, amount: 25000, currency: "IDR", category: "Hosting", date: new Date("2026-12-15T05:00:00.000Z") },
    { type: "INCOME" as const, amount: 0.1, currency: "USD", category: "Invoice", date: new Date("2026-12-15T05:00:00.000Z") },
    { type: "INCOME" as const, amount: 0.2, currency: "USD", category: "Invoice", date: new Date("2026-12-15T05:00:00.000Z") },
    { type: "INCOME" as const, amount: 9.7, currency: "USD", category: "Invoice", date: new Date("2026-12-15T05:00:00.000Z") },
  ];

  const idr = summarizeTransactions(sample.filter((t) => t.currency === "IDR"), "IDR");
  assert.equal(idr.totalIncome, 125000);
  assert.equal(idr.totalExpense, 25000);
  assert.equal(idr.netProfit, 100000);

  const usd = summarizeTransactions(sample.filter((t) => t.currency === "USD"), "USD");
  assert.equal(usd.totalIncome, 10);
  assert.equal(usd.totalExpense, 0);
  assert.equal(usd.netProfit, 10);
});

test("buildReportCsv and buildReportPdfBytes handle empty, long text, and multi-page datasets", () => {
  const emptyCsv = buildReportCsv({
    currency: "IDR",
    totalIncome: 0,
    totalExpense: 0,
    netProfit: 0,
    transactions: [],
  });
  assert.equal(emptyCsv.trim().split("\n").length, 1);

  const emptyPdf = buildReportPdfBytes({
    title: "Laporan Keuangan Kosong",
    periodLabel: "Desember 2026",
    currency: "IDR",
    totalIncome: 0,
    totalExpense: 0,
    netProfit: 0,
    transactions: [],
  });
  assert.ok(emptyPdf.byteLength > 100);

  const manyTransactions = Array.from({ length: 65 }, (_, i) => ({
    id: `tx-${i}`,
    date: new Date("2026-12-15T05:00:00.000Z"),
    category: i % 2 === 0 ? "Pembayaran Invoice" : "Operasional",
    description: i === 0 ? `=SUM(A1:A2), "quoted" ${"panjang ".repeat(20)}` : `Transaksi #${i + 1}`,
    type: (i % 2 === 0 ? "INCOME" : "EXPENSE") as "INCOME" | "EXPENSE",
    amount: 10000,
    currency: "IDR",
  }));

  const csv = buildReportCsv({
    currency: "IDR",
    totalIncome: 330000,
    totalExpense: 320000,
    netProfit: 10000,
    transactions: manyTransactions,
  });
  const lines = csv.trim().split("\n");
  assert.equal(lines.length, 66); // 1 header + 65 rows
  assert.ok(lines[1].includes("'=SUM(A1:A2)"));

  const multiPagePdf = buildReportPdfBytes({
    title: "Laporan Tahunan 2026",
    periodLabel: "Tahun 2026",
    currency: "IDR",
    totalIncome: 330000,
    totalExpense: 320000,
    netProfit: 10000,
    transactions: manyTransactions,
  });
  assert.ok(multiPagePdf.byteLength > emptyPdf.byteLength);
});
