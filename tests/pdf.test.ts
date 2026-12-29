import test from "node:test";
import assert from "node:assert/strict";
import { generateInvoicePDF } from "../lib/services/invoice/pdf";
import { generateProposalPdf } from "../lib/services/proposal/pdf";

const invoice = (rows: number, currency = "IDR") => {
  const items = Array.from({ length: rows }, (_, index) => ({
    id: String(index),
    description: `Pekerjaan ${index + 1}`,
    quantity: 1,
    rate: 100,
    amount: 100,
  }));
  return generateInvoicePDF({
    number: "INV-2026-001",
    clientName: "Klien Uji",
    projectName: "Proyek Uji",
    date: "2026-12-16",
    dueDate: "2027-01-15",
    items,
    subtotal: rows * 100,
    tax: 0,
    discount: 0,
    total: rows * 100,
    currency,
    status: "UNPAID",
  });
};

test("a short invoice stays on one page and a long one continues", () => {
  assert.equal(invoice(3).getNumberOfPages(), 1);
  assert.ok(invoice(40).getNumberOfPages() > 1);
  assert.equal(invoice(3, "USD").getNumberOfPages(), 1);
});

test("a proposal with items and long sections renders on several pages", () => {
  const proposal = generateProposalPdf({
    title: "Situs profil",
    clientName: "Klien Uji",
    status: "SENT",
    total: 300,
    currency: "USD",
    items: [{ description: "Desain", quantity: 2, rate: 150 }],
    sections: [{ title: "Ruang lingkup", body: "Kalimat panjang untuk menguji pemotongan halaman. ".repeat(200) }],
  });
  assert.ok(proposal.getNumberOfPages() > 1);
});
