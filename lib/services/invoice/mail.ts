import { createHash } from "node:crypto";
import { z } from "zod";
import { getBusinessProfile } from "@/lib/db/business";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import {
  deliverPending,
  DeliverPendingOptions,
  EmailMessage,
  EmailProvider,
  enqueue,
} from "@/lib/services/email/delivery";
import type { InvoiceItem } from "@/lib/services/invoice/calculator";
import { getInvoiceBalances } from "@/lib/services/invoice/balanceQuery";
import { getInvoicePayments } from "@/lib/services/invoice/payment";
import { generateInvoicePDF, invoicePaymentSummary } from "@/lib/services/invoice/pdf";
import { formatWibDate } from "@/lib/services/finance/reportExport";

const emailSchema = z.string().trim().email("Alamat email penerima tidak valid.");

export class InvoiceMailError extends Error {
  constructor(public status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function buildInvoiceMailPayload(invoiceId: string, recipient: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { client: true, project: true },
  });
  if (!invoice) {
    throw new InvoiceMailError(404, "Invoice tidak ditemukan.");
  }

  const paymentDetails = await getInvoicePayments(invoiceId);
  const summary = invoicePaymentSummary(paymentDetails.balance, invoice.currency);
  const activePayments = paymentDetails.payments
    .filter((p) => !p.voidedAt)
    .map((p) => ({ receivedOn: p.receivedOn, label: p.label, amount: p.amount }));

  const items = Array.isArray(invoice.items) ? (invoice.items as unknown as InvoiceItem[]) : [];
  const business = await getBusinessProfile();
  const pdfDoc = generateInvoicePDF({
    business,
    number: invoice.number,
    clientName: invoice.client.name,
    clientCompany: invoice.client.company,
    clientEmail: recipient,
    projectName: invoice.project.name,
    date: formatWibDate(invoice.createdAt),
    dueDate: formatWibDate(invoice.dueDate),
    items,
    subtotal: invoice.subtotal,
    tax: invoice.tax,
    discount: invoice.discount,
    total: invoice.total,
    currency: invoice.currency,
    status: invoice.status,
    paidAmount: paymentDetails.balance.paidMinor > 0 ? invoice.total - (paymentDetails.balance.remainingMinor / (invoice.currency === "IDR" ? 1 : 100)) : 0,
    remainingAmount: paymentDetails.balance.remainingMinor / (invoice.currency === "IDR" ? 1 : 100),
    payments: activePayments,
  });
  const pdfBase64 = Buffer.from(pdfDoc.output("arraybuffer")).toString("base64");
  const dueText = formatDate(invoice.dueDate, "long");

  const balanceBlock =
    paymentDetails.balance.paidMinor > 0
      ? `<p>Sudah diterima: <strong>${escapeHtml(summary.paidText)}</strong>. Sisa tagihan: <strong>${escapeHtml(summary.remainingText)}</strong></p>`
      : `<p>Sisa tagihan: <strong>${escapeHtml(summary.remainingText)}</strong></p>`;

  return {
    invoice,
    balance: paymentDetails.balance,
    summary,
    payload: {
      to: recipient,
      subject: `Invoice ${invoice.number}: ${invoice.project.name}`,
      html: `<p>Halo ${escapeHtml(invoice.client.name)},</p>
<p>Terlampir invoice <strong>${escapeHtml(invoice.number)}</strong> untuk proyek <strong>${escapeHtml(invoice.project.name)}</strong> sebesar <strong>${escapeHtml(summary.totalText)}</strong> dengan jatuh tempo <strong>${escapeHtml(dueText)}</strong>.</p>
${balanceBlock}
<p>Terima kasih,<br>${escapeHtml(business.name)}</p>`,
      attachments: [
        {
          filename: `Invoice_${invoice.number}.pdf`,
          content: pdfBase64,
        },
      ],
      remainingMinor: paymentDetails.balance.remainingMinor,
    },
  };
}

export async function queueInvoiceEmail(
  invoiceId: string,
  options?: { recipientEmail?: string; resend?: boolean },
) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { client: true },
  });
  if (!invoice) {
    throw new InvoiceMailError(404, "Invoice tidak ditemukan.");
  }

  const candidate = options?.recipientEmail?.trim() || invoice.client.email?.trim() || "";
  const parsed = emailSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new InvoiceMailError(400, "Alamat email penerima kosong atau tidak valid.");
  }

  const sends = { sourceId: invoice.id, kind: "INVOICE_SEND" };
  if (!options?.resend) {
    const earlier = await prisma.emailDelivery.findFirst({
      where: { ...sends, status: { in: ["SENT", "UNCERTAIN", "CLAIMED"] } },
      select: { status: true },
    });
    if (earlier) {
      throw new InvoiceMailError(
        409,
        earlier.status === "SENT"
          ? "Invoice ini sudah pernah dikirim. Centang \"Kirim lagi\" kalau memang mau mengirim ulang."
          : "Pengiriman sebelumnya belum pasti sampai. Tanyakan ke klien dulu, lalu centang \"Kirim lagi\" kalau belum diterima.",
      );
    }
  }

  const { balance, payload } = await buildInvoiceMailPayload(invoiceId, parsed.data);
  const revision = invoice.updatedAt.getTime();
  // The email service refuses a known key with other content, so a corrected address needs its own.
  const recipientHash = createHash("sha256").update(parsed.data.toLowerCase()).digest("hex").slice(0, 12);
  const key = options?.resend
    ? `invoice:resend:${invoice.id}:${Date.now()}`
    : `invoice:send:${invoice.id}:v${revision}:r${balance.remainingMinor}:${recipientHash}`;
  const content = { ...payload, revision: invoice.updatedAt.toISOString(), resend: Boolean(options?.resend) };

  await enqueue(key, invoice.id, { kind: "INVOICE_SEND", payload: content });
  // Pressing send again retries a failed message now, with the address on screen, and replaces an older waiting one.
  await prisma.emailDelivery.updateMany({
    where: { key, status: { in: ["PENDING", "FAILED"] } },
    data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date(0), errorCode: null, payload: content },
  });
  await prisma.emailDelivery.updateMany({
    where: { ...sends, status: "PENDING", key: { not: key } },
    data: { status: "CANCELLED", errorCode: "SUPERSEDED" },
  });
  return { key };
}

/** Sends right away. When the email service is down the message stays queued and pg_cron retries it. */
export async function sendInvoiceEmail(
  invoiceId: string,
  options?: { recipientEmail?: string; resend?: boolean; provider?: EmailProvider },
) {
  const { key } = await queueInvoiceEmail(invoiceId, options);
  await processInvoiceMailDeliveries(new Date(), { key, provider: options?.provider });
  return prisma.emailDelivery.findUniqueOrThrow({ where: { key }, select: { status: true, errorCode: true } });
}

export async function processInvoiceMailDeliveries(
  now = new Date(),
  options?: Pick<DeliverPendingOptions, "batchSize" | "key" | "provider" | "paused">,
) {
  return deliverPending(now, {
    ...options,
    async shouldSend(message: EmailMessage) {
      // Reminders go to Telegram now. Ones still queued from before must not reach a client.
      if (message.kind !== "INVOICE_SEND") return false;
      const payload = (message.payload ?? {}) as { to?: string; remainingMinor?: number };
      const bal = (await getInvoiceBalances([message.sourceId], now)).get(message.sourceId);
      if (bal && payload.to && payload.remainingMinor !== bal.remainingMinor) {
        const refreshed = await buildInvoiceMailPayload(message.sourceId, payload.to);
        await prisma.emailDelivery.update({
          where: { id: message.id },
          data: { payload: refreshed.payload },
        });
        message.payload = refreshed.payload;
      }
      return true;
    },
    async onSent(message: EmailMessage) {
      if (message.kind === "INVOICE_SEND") {
        await prisma.invoice.updateMany({
          where: { id: message.sourceId, status: "DRAFT" },
          data: { status: "SENT", sentAt: now },
        });
        await prisma.invoice.updateMany({
          where: { id: message.sourceId, status: { not: "DRAFT" } },
          data: { sentAt: now },
        });
      }
    },
  });
}
