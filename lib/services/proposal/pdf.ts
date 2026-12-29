import type { jsPDF } from "jspdf";
import type { BusinessProfile } from "@/lib/business";
import { formatDate } from "@/lib/dates";
import { ArvelloDocument } from "@/lib/pdf/document";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import type { ProposalItem } from "./content";

export interface ProposalSection {
  title: string;
  body: string;
}

export interface ProposalPdfInput {
  title: string;
  clientName: string;
  clientCompany?: string | null;
  status: string;
  total: number;
  currency: string;
  sections: ProposalSection[];
  items?: ProposalItem[];
  sentAt?: string | Date | null;
  expiresAt?: string | Date | null;
  approvalUrl?: string;
  business?: BusinessProfile;
}

export function generateProposalPdf(input: ProposalPdfInput): jsPDF {
  const money = (amount: number) => formatCurrency(amount, input.currency);
  const pdf = new ArvelloDocument("Proposal", input.title, input.business);
  const client = input.clientCompany ? `${input.clientName}, ${input.clientCompany}` : input.clientName;

  pdf.header({
    title: input.title,
    subtitle: `Proposal untuk ${client}`,
    meta: [
      ...(input.sentAt ? [{ label: "Dikirim", value: formatDate(input.sentAt, "long") }] : []),
      ...(input.expiresAt ? [{ label: "Berlaku sampai", value: formatDate(input.expiresAt, "long") }] : []),
      { label: "Nilai proyek", value: money(input.total) },
    ],
  });

  for (const section of input.sections.filter(({ body }) => body.trim())) {
    pdf.heading(section.title);
    pdf.paragraph(section.body);
    pdf.y += 20;
  }

  pdf.heading("Biaya", 90);
  if (input.items?.length) {
    pdf.table(
      [
        { label: "Pekerjaan", width: 251 },
        { label: "Jumlah", width: 48, align: "right" },
        { label: "Harga", width: 100, align: "right" },
        { label: "Total", width: 100.28, align: "right" },
      ],
      input.items.map((item) => [
        { text: item.description },
        { text: item.quantity.toLocaleString("id-ID") },
        { text: money(item.rate) },
        { text: money(item.quantity * item.rate), role: "strong" },
      ]),
    );
  }
  pdf.totals([{ label: "Total", value: money(input.total), emphasis: true }]);
  pdf.y += 22;

  if (input.approvalUrl && ["SENT", "VIEWED"].includes(input.status)) {
    pdf.heading("Persetujuan");
    pdf.paragraph(`Buka tautan ini untuk menyetujui atau menolak proposal:\n${input.approvalUrl}`);
  }
  return pdf.finish();
}

export function buildProposalPdfBytes(input: ProposalPdfInput): Uint8Array {
  return new Uint8Array(generateProposalPdf(input).output("arraybuffer"));
}
