"use client";

import { DEFAULT_BUSINESS_PROFILE, type BusinessProfile } from "@/lib/business";
import type { InvoiceData } from "@/lib/db/store";
import { minorToAmount } from "@/lib/services/invoice/balance";
import type { ProposalPdfInput } from "@/lib/services/proposal/pdf";
import type { ReportPdfInput } from "@/lib/services/finance/reportPdf";

// PDF code and its embedded fonts load on the first download, not with the page.

function save(bytes: ArrayBuffer | Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.replace(/[^\w.-]+/g, "_");
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Data PDF gagal dimuat.");
  return res.json();
}

const getBusiness = () => getJson<BusinessProfile>("/api/settings/business");

export async function downloadInvoicePdf(invoice: InvoiceData) {
  const [{ generateInvoicePDF }, business, history] = await Promise.all([
    import("@/lib/services/invoice/pdf"),
    getBusiness(),
    getJson<{
      balance: { paidMinor: number; remainingMinor: number };
      payments: { receivedOn: string; label: string; amount: number; voidedAt: string | null }[];
    }>(`/api/invoices/${invoice.id}/payments`),
  ]);
  const doc = generateInvoicePDF({
    ...invoice,
    date: invoice.createdAt,
    paidAmount: minorToAmount(history.balance.paidMinor, invoice.currency),
    remainingAmount: minorToAmount(history.balance.remainingMinor, invoice.currency),
    payments: history.payments.filter((payment) => !payment.voidedAt),
    business,
  });
  save(doc.output("arraybuffer"), `Invoice_${invoice.number}.pdf`);
}

export async function downloadProposalPdf(input: ProposalPdfInput) {
  const [{ generateProposalPdf }, business] = await Promise.all([
    import("@/lib/services/proposal/pdf"),
    input.business ?? getBusiness().catch(() => DEFAULT_BUSINESS_PROFILE),
  ]);
  save(generateProposalPdf({ ...input, business }).output("arraybuffer"), `Proposal_${input.title}.pdf`);
}

export async function downloadReportPdf(input: ReportPdfInput) {
  const [{ buildReportPdfBytes }, business] = await Promise.all([
    import("@/lib/services/finance/reportPdf"),
    getBusiness(),
  ]);
  save(buildReportPdfBytes({ ...input, business }), `Laporan_Keuangan_${input.currency}_${input.periodLabel}.pdf`);
}
