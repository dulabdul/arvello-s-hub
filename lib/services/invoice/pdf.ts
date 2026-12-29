import type { jsPDF } from "jspdf";
import type { BusinessProfile } from "@/lib/business";
import { formatDate } from "@/lib/dates";
import { ArvelloDocument, CONTENT_WIDTH, MARGIN, PDF_COLOR } from "@/lib/pdf/document";
import { INVOICE_STATUS_MAP, type InvoiceStatus } from "@/types/status";
import { BCA_LOGO, JAGO_LOGO } from "../../constants/banks";
import { formatCurrency, InvoiceItem } from "./calculator";
import { Balance, minorToAmount } from "./balance";

export interface InvoicePaymentLine {
  receivedOn: string;
  label: string;
  amount: number;
}

export function invoicePaymentSummary(balance: Balance, currency: string) {
  return {
    totalText: formatCurrency(minorToAmount(balance.totalMinor, currency), currency),
    paidText: formatCurrency(minorToAmount(balance.paidMinor, currency), currency),
    remainingText: formatCurrency(minorToAmount(balance.remainingMinor, currency), currency),
  };
}

export interface InvoicePDFData {
  number: string;
  clientName: string;
  clientCompany?: string | null;
  clientEmail?: string | null;
  projectName: string;
  date: string;
  dueDate: string;
  items: InvoiceItem[];
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  currency: string;
  status: string;
  paidAmount?: number;
  remainingAmount?: number;
  payments?: InvoicePaymentLine[];
  business?: BusinessProfile;
}

const BANK_LOGOS = [
  // The BCA file has wide transparent padding, so it is drawn larger and pulled back to the margin.
  { match: /\bbca\b/i, data: BCA_LOGO, width: 54, height: 40.7, offset: 2 },
  { match: /\bjago\b/i, data: JAGO_LOGO, width: 38, height: 16, offset: 0 },
];

/** Contacts saved with only a phone number read badly on a document, so the company name leads. */
function recipient({ clientName, clientCompany }: InvoicePDFData) {
  const onlyPhone = /^[\d\s+()-]+$/.test(clientName.trim());
  if (onlyPhone && clientCompany) return { name: clientCompany, company: null };
  return { name: clientName, company: clientCompany && clientCompany !== clientName ? clientCompany : null };
}

function drawBankAccounts(pdf: ArvelloDocument) {
  const { bankAccounts, invoiceNote } = pdf.business;
  if (bankAccounts.length > 0) {
    pdf.heading("Pembayaran", 74);
    const width = CONTENT_WIDTH / 2;
    for (let index = 0; index < bankAccounts.length; index += 2) {
      pdf.ensure(54);
      bankAccounts.slice(index, index + 2).forEach((account, column) => {
        const x = MARGIN + column * width;
        const logo = BANK_LOGOS.find(({ match }) => match.test(account.bank));
        if (logo) {
          pdf.doc.addImage(logo.data, "PNG", x - logo.offset, pdf.y + 8 - logo.height / 2, logo.width, logo.height);
        } else {
          pdf.text(account.bank, x, pdf.y + 12, { role: "strong", size: 10, width: width - 16 });
        }
        pdf.text(account.number, x, pdf.y + 33, { role: "strong", size: 12, width: width - 16 });
        pdf.text(`a.n. ${account.holder}`, x, pdf.y + 46, { size: 9, color: PDF_COLOR.muted, width: width - 16 });
      });
      pdf.y += 58;
    }
  }
  if (invoiceNote) pdf.paragraph(invoiceNote, 9.5);
}

export function generateInvoicePDF(data: InvoicePDFData): jsPDF {
  const money = (amount: number) => formatCurrency(amount, data.currency);
  const pdf = new ArvelloDocument("Invoice", data.number, data.business);
  const paid = data.paidAmount ?? 0;
  const remaining = data.remainingAmount ?? (data.status === "PAID" ? 0 : data.total);
  const settled = data.status === "PAID" || (paid > 0 && remaining <= 0);
  const status = INVOICE_STATUS_MAP[data.status as InvoiceStatus]?.label ?? data.status;

  pdf.header({
    title: "Invoice",
    subtitle: data.number,
    meta: [
      { label: "Tanggal terbit", value: formatDate(data.date, "long") },
      { label: "Jatuh tempo", value: formatDate(data.dueDate, "long") },
      { label: "Status", value: !settled && paid > 0 ? "Dibayar sebagian" : status },
    ],
  });

  const top = pdf.y;
  const client = recipient(data);
  pdf.text("Untuk", MARGIN, top, { size: 8.5, color: PDF_COLOR.muted });
  let left = top + 17;
  left += pdf.text(client.name, MARGIN, left, { role: "strong", size: 13, width: 250, leading: 17 });
  if (client.company) left += pdf.text(client.company, MARGIN, left, { width: 250 });
  if (data.clientEmail) left += pdf.text(data.clientEmail, MARGIN, left, { color: PDF_COLOR.muted, width: 250 });
  left += 3;
  left += pdf.text(`Proyek: ${data.projectName}`, MARGIN, left, { color: PDF_COLOR.muted, width: 250 });

  const right = MARGIN + CONTENT_WIDTH;
  pdf.text(settled ? "Lunas, total dibayar" : "Yang perlu dibayar", right, top, {
    size: 8.5,
    color: PDF_COLOR.muted,
    align: "right",
  });
  pdf.text(money(settled ? data.total : remaining), right, top + 28, {
    role: "display",
    size: 25,
    color: PDF_COLOR.cobalt,
    align: "right",
    width: 240,
  });
  if (!settled) {
    pdf.text(`sebelum ${formatDate(data.dueDate, "long")}`, right, top + 46, {
      color: PDF_COLOR.muted,
      align: "right",
      width: 240,
    });
  }

  pdf.y = Math.max(left, top + 58) + 14;
  pdf.table(
    [
      { label: "Deskripsi", width: 251 },
      { label: "Jumlah", width: 48, align: "right" },
      { label: "Tarif", width: 100, align: "right" },
      { label: "Total", width: 100.28, align: "right" },
    ],
    data.items.map((item) => [
      { text: item.description },
      { text: item.quantity.toLocaleString("id-ID") },
      { text: money(item.rate) },
      { text: money(item.quantity * item.rate), role: "strong" },
    ]),
  );

  pdf.totals([
    { label: "Subtotal", value: money(data.subtotal) },
    ...(data.tax ? [{ label: "Pajak", value: money(data.tax) }] : []),
    ...(data.discount ? [{ label: "Diskon", value: `-${money(data.discount)}` }] : []),
    { label: "Total", value: money(data.total), emphasis: paid === 0 || settled },
    ...(paid > 0 && !settled
      ? [
          { label: "Sudah diterima", value: `-${money(paid)}` },
          { label: "Sisa tagihan", value: money(remaining), emphasis: true },
        ]
      : []),
  ]);
  pdf.y += 18;

  if (data.payments?.length) {
    pdf.heading("Pembayaran yang sudah diterima");
    pdf.table(
      [
        { label: "Tanggal", width: 120 },
        { label: "Keterangan", width: 259 },
        { label: "Nominal", width: 120.28, align: "right" },
      ],
      data.payments.map((payment) => [
        { text: formatDate(payment.receivedOn) },
        { text: payment.label },
        { text: money(payment.amount), role: "strong" },
      ]),
    );
    pdf.y += 16;
  }

  if (settled) pdf.paragraph("Tagihan ini sudah lunas. Terima kasih atas pembayarannya.", 10);
  else drawBankAccounts(pdf);

  return pdf.finish();
}
