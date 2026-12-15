import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import {
  deliverPending,
  DeliverPendingOptions,
  EmailMessage,
  enqueue,
} from "@/lib/services/email/delivery";
import { formatCurrency, InvoiceItem } from "@/lib/services/invoice/calculator";
import { generateInvoicePDF } from "@/lib/services/invoice/pdf";
import { formatWibDate, getWibParts } from "@/lib/services/finance/reportExport";

const emailSchema = z.string().trim().email("Alamat email penerima tidak valid.");

export class InvoiceMailError extends Error {
  constructor(public status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

function wibDayNumber(date: Date): number {
  const { year, month, day } = getWibParts(date);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function queueInvoiceEmail(
  invoiceId: string,
  options?: { recipientEmail?: string; resend?: boolean },
) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { client: true, project: true },
  });
  if (!invoice) {
    throw new InvoiceMailError(404, "Invoice tidak ditemukan.");
  }

  const candidate = options?.recipientEmail?.trim() || invoice.client.email?.trim() || "";
  const parsed = emailSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new InvoiceMailError(400, "Alamat email penerima kosong atau tidak valid.");
  }

  const items = Array.isArray(invoice.items) ? (invoice.items as unknown as InvoiceItem[]) : [];
  const pdfDoc = generateInvoicePDF({
    number: invoice.number,
    clientName: invoice.client.name,
    clientCompany: invoice.client.company,
    clientEmail: parsed.data,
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
  });
  const pdfBase64 = Buffer.from(pdfDoc.output("arraybuffer")).toString("base64");

  const revision = invoice.updatedAt.getTime();
  const key = options?.resend
    ? `invoice:resend:${invoice.id}:${Date.now()}`
    : `invoice:send:${invoice.id}:v${revision}`;

  const totalText = formatCurrency(invoice.total, invoice.currency);
  const dueText = formatWibDate(invoice.dueDate);

  await enqueue(key, invoice.id, {
    kind: "INVOICE_SEND",
    payload: {
      to: parsed.data,
      subject: `Invoice ${invoice.number} — ${invoice.project.name}`,
      html: `<p>Halo ${escapeHtml(invoice.client.name)},</p>
<p>Terlampir invoice <strong>${escapeHtml(invoice.number)}</strong> untuk proyek <strong>${escapeHtml(invoice.project.name)}</strong> sebesar <strong>${escapeHtml(totalText)}</strong> dengan jatuh tempo <strong>${escapeHtml(dueText)}</strong>.</p>
<p>Terima kasih.</p>`,
      attachments: [
        {
          filename: `Invoice_${invoice.number}.pdf`,
          content: pdfBase64,
        },
      ],
      revision: invoice.updatedAt.toISOString(),
      resend: Boolean(options?.resend),
    },
  });

  const delivery = await prisma.emailDelivery.findUnique({
    where: { key },
    select: { key: true, status: true, attempts: true, createdAt: true },
  });

  return {
    key,
    status: delivery?.status ?? "PENDING",
    queued: true,
  };
}

export async function scheduleInvoiceReminders(now = new Date()) {
  const todayDay = wibDayNumber(now);
  const candidates = await prisma.invoice.findMany({
    where: {
      status: { in: ["SENT", "UNPAID", "OVERDUE"] },
    },
    include: {
      client: { select: { name: true, email: true } },
      project: { select: { name: true } },
    },
  });

  let overdueUpdated = 0;
  let queued = 0;

  for (const inv of candidates) {
    const dueDay = wibDayNumber(inv.dueDate);
    const diffDays = dueDay - todayDay;

    if (diffDays < 0 && inv.status !== "OVERDUE") {
      const updated = await prisma.invoice.updateMany({
        where: { id: inv.id, status: { in: ["SENT", "UNPAID"] } },
        data: { status: "OVERDUE" },
      });
      overdueUpdated += updated.count;
    }

    const stage =
      diffDays === 3 ? "H-3" : diffDays === 0 ? "H0" : diffDays === -3 ? "H+3" : null;
    if (!stage) continue;

    const recipient = inv.client.email?.trim() || "";
    if (!emailSchema.safeParse(recipient).success) continue;

    const dueDateWib = formatWibDate(inv.dueDate);
    const key = `invoice:reminder:${inv.id}:${dueDateWib}:${stage}`;
    const totalText = formatCurrency(inv.total, inv.currency);
    const stageLabel =
      stage === "H-3"
        ? "akan jatuh tempo dalam 3 hari"
        : stage === "H0"
          ? "jatuh tempo hari ini"
          : "telah melewati jatuh tempo 3 hari";

    await enqueue(key, inv.id, {
      kind: "INVOICE_REMINDER",
      payload: {
        to: recipient,
        subject: `Pengingat Invoice ${inv.number} (${stage})`,
        html: `<p>Halo ${escapeHtml(inv.client.name)},</p>
<p>Pengingat untuk invoice <strong>${escapeHtml(inv.number)}</strong> (${escapeHtml(inv.project.name)}) sebesar <strong>${escapeHtml(totalText)}</strong> yang ${stageLabel} (${escapeHtml(dueDateWib)}).</p>`,
        dueDateIso: inv.dueDate.toISOString(),
        stage,
      },
    });
    queued++;
  }

  return { overdueUpdated, queued };
}

export async function processInvoiceMailDeliveries(
  now = new Date(),
  options?: Pick<DeliverPendingOptions, "batchSize" | "provider" | "paused">,
) {
  return deliverPending(now, {
    ...options,
    async shouldSend(message: EmailMessage) {
      if (message.kind === "INVOICE_REMINDER") {
        const inv = await prisma.invoice.findUnique({
          where: { id: message.sourceId },
          select: { status: true, dueDate: true },
        });
        if (!inv || inv.status === "PAID" || inv.status === "DRAFT") {
          return false;
        }
        const payload = (message.payload ?? {}) as { dueDateIso?: string };
        if (payload.dueDateIso && inv.dueDate.toISOString() !== payload.dueDateIso) {
          return false;
        }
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
