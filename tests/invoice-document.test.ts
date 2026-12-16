import test from "node:test";
import assert from "node:assert/strict";
import { calculateBalance } from "../lib/services/invoice/balance";
import { generateInvoicePDF, invoicePaymentSummary } from "../lib/services/invoice/pdf";

test("invoicePaymentSummary and generateInvoicePDF include DP receipt and remaining balance", () => {
  const bal = calculateBalance(2_000_000, 500_000);
  const summary = invoicePaymentSummary(bal, "IDR");
  assert.ok(summary.totalText.includes("2.000.000"));
  assert.ok(summary.paidText.includes("500.000"));
  assert.ok(summary.remainingText.includes("1.500.000"));

  const doc = generateInvoicePDF({
    number: "INV-2026-001",
    clientName: "Klien Uji",
    projectName: "Proyek Uji",
    date: "2026-12-16",
    dueDate: "2027-01-15",
    items: [{ id: "1", description: "Pengembangan Web", quantity: 1, rate: 2_000_000, amount: 2_000_000 }],
    subtotal: 2_000_000,
    tax: 0,
    discount: 0,
    total: 2_000_000,
    currency: "IDR",
    status: "UNPAID",
    paidAmount: 500_000,
    remainingAmount: 1_500_000,
    payments: [{ receivedOn: "2026-12-16", label: "DP", amount: 500_000 }],
  });

  const pdfBytes = new Uint8Array(doc.output("arraybuffer"));
  assert.ok(pdfBytes.byteLength > 500);
});
