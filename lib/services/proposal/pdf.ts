import { jsPDF } from "jspdf";
import { formatCurrency } from "@/lib/services/invoice/calculator";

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
}

export function generateProposalPdf(input: ProposalPdfInput): jsPDF {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  let y = 52;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  const titleLines = doc.splitTextToSize(input.title, pageWidth - margin * 2) as string[];
  doc.text(titleLines, margin, y);
  y += titleLines.length * 22 + 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  const recipient = input.clientCompany
    ? `${input.clientName} (${input.clientCompany})`
    : input.clientName;
  doc.text(`Dipersiapkan untuk: ${recipient}`, margin, y);
  y += 16;
  doc.text(`Status: ${input.status}  |  Total: ${formatCurrency(input.total, input.currency)}`, margin, y);
  y += 22;

  doc.line(margin, y, pageWidth - margin, y);
  y += 20;

  for (const section of input.sections) {
    if (y > pageHeight - 90) {
      doc.addPage();
      y = 52;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(section.title, margin, y);
    y += 16;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const bodyLines = doc.splitTextToSize(section.body || "-", pageWidth - margin * 2) as string[];
    for (const line of bodyLines) {
      if (y > pageHeight - margin) {
        doc.addPage();
        y = 52;
      }
      doc.text(line, margin, y);
      y += 14;
    }
    y += 12;
  }

  if (y > pageHeight - 70) {
    doc.addPage();
    y = 52;
  }
  doc.line(margin, y, pageWidth - margin, y);
  y += 20;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(`Total Estimasi: ${formatCurrency(input.total, input.currency)}`, margin, y);

  return doc;
}

export function buildProposalPdfBytes(input: ProposalPdfInput): Uint8Array {
  return new Uint8Array(generateProposalPdf(input).output("arraybuffer"));
}
