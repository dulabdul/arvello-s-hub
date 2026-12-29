import { z } from "zod";
import { getBusinessProfile } from "@/lib/db/business";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import {
  deliverPending,
  DeliverPendingOptions,
  EmailMessage,
  enqueue,
} from "@/lib/services/email/delivery";
import { formatCurrency, InvoiceItem } from "@/lib/services/invoice/calculator";
import { getInvoiceBalances } from "@/lib/services/invoice/balanceQuery";
import { getInvoicePayments } from "@/lib/services/invoice/payment";
import { generateInvoicePDF, invoicePaymentSummary } from "@/lib/services/invoice/pdf";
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

  const { balance, payload } = await buildInvoiceMailPayload(invoiceId, parsed.data);
  const revision = invoice.updatedAt.getTime();
  const key = options?.resend
    ? `invoice:resend:${invoice.id}:${Date.now()}`
    : `invoice:send:${invoice.id}:v${revision}:r${balance.remainingMinor}`;

  await enqueue(key, invoice.id, {
    kind: "INVOICE_SEND",
    payload: {
      ...payload,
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

  const balances = await getInvoiceBalances(candidates.map((c) => c.id), now);

  let overdueUpdated = 0;
  let queued = 0;

  for (const inv of candidates) {
    const bal = balances.get(inv.id);
    if (!bal || bal.remainingMinor <= 0) continue;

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
    const summary = invoicePaymentSummary(bal, inv.currency);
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
<p>Pengingat untuk invoice <strong>${escapeHtml(inv.number)}</strong> (${escapeHtml(inv.project.name)}) dengan total <strong>${escapeHtml(summary.totalText)}</strong>, sudah diterima <strong>${escapeHtml(summary.paidText)}</strong>, sisa tagihan <strong>${escapeHtml(summary.remainingText)}</strong> yang ${stageLabel} (${escapeHtml(dueDateWib)}).</p>`,
        dueDateIso: inv.dueDate.toISOString(),
        stage,
        remainingMinor: bal.remainingMinor,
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
          include: {
            client: { select: { name: true } },
            project: { select: { name: true } },
          },
        });
        if (!inv || inv.status === "PAID" || inv.status === "DRAFT") {
          return false;
        }
        const payload = (message.payload ?? {}) as {
          to?: string;
          subject?: string;
          html?: string;
          dueDateIso?: string;
          stage?: string;
          remainingMinor?: number;
        };
        if (payload.dueDateIso && inv.dueDate.toISOString() !== payload.dueDateIso) {
          return false;
        }
        const bal = (await getInvoiceBalances([inv.id], now)).get(inv.id);
        if (!bal || bal.remainingMinor <= 0) {
          return false;
        }
        if (payload.remainingMinor !== bal.remainingMinor) {
          const summary = invoicePaymentSummary(bal, inv.currency);
          const dueDateWib = formatWibDate(inv.dueDate);
          const updatedPayload = {
            ...payload,
            remainingMinor: bal.remainingMinor,
            html: `<p>Halo ${escapeHtml(inv.client.name)},</p>
<p>Pengingat untuk invoice <strong>${escapeHtml(inv.number)}</strong> (${escapeHtml(inv.project.name)}) dengan total <strong>${escapeHtml(summary.totalText)}</strong>, sudah diterima <strong>${escapeHtml(summary.paidText)}</strong>, sisa tagihan <strong>${escapeHtml(summary.remainingText)}</strong> (${escapeHtml(dueDateWib)}).</p>`,
          };
          await prisma.emailDelivery.update({
            where: { id: message.id },
            data: { payload: updatedPayload },
          });
          message.payload = updatedPayload;
        }
      } else if (message.kind === "INVOICE_SEND") {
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

export { formatCurrency };
