import type { DraftContent } from "./input";
import { randomUUID } from "crypto";
import { Invoice, InvoiceStatus, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { calculateSubtotal, calculateTotal, InvoiceItem } from "./calculator";
import {
  Balance,
  calculateBalance,
  classifyReceiptLabel,
  minorToAmount,
  parseAmountToMinor,
  parseReceivedOn,
} from "./balance";
import { formatWibDate, getWibParts } from "@/lib/services/finance/reportExport";

type Tx = Prisma.TransactionClient;

export class PaymentError extends Error {
  constructor(
    public status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
    this.name = "PaymentError";
  }
}

export const recordPaymentSchema = z
  .object({
    amountMinor: z.number().int().positive("Nominal pembayaran harus lebih dari nol."),
    receivedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD."),
    paymentKey: z.string().uuid("paymentKey harus berupa UUID yang valid."),
    note: z.string().trim().max(500, "Catatan maksimal 500 karakter.").optional(),
  })
  .strict();

export const voidPaymentSchema = z
  .object({
    reason: z.string().trim().min(1, "Alasan pembatalan wajib diisi.").max(500),
  })
  .strict();

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export interface PaymentResult {
  paymentId: string;
  invoiceId: string;
  currency: string;
  balance: Balance;
  status: InvoiceStatus;
  paidAt: string | null;
  replayed: boolean;
}

async function atomic<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work);
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        !["P2034", "P2002"].includes(error.code) ||
        attempt >= 3
      ) {
        throw error;
      }
    }
  }
}

async function lockInvoice(tx: Tx, id: string): Promise<Invoice> {
  const [invoice] = await tx.$queryRaw<Invoice[]>`
    SELECT * FROM "Invoice" WHERE id = ${id} FOR UPDATE`;
  if (!invoice) {
    throw new PaymentError(404, "Invoice tidak ditemukan. Muat ulang daftar invoice.");
  }
  return invoice;
}

function todayWibStart(now: Date): Date {
  const wib = getWibParts(now);
  return new Date(Date.UTC(wib.year, wib.month - 1, wib.day, -7, 0, 0, 0));
}

function isInvoiceOverdue(invoice: Pick<Invoice, "dueDate" | "status">, remainingMinor: number, now: Date): boolean {
  if (remainingMinor <= 0 || invoice.status === "DRAFT") return false;
  const dueWib = formatWibDate(invoice.dueDate);
  const todayWib = formatWibDate(now);
  return dueWib < todayWib;
}

async function computeInvoiceBalanceTx(tx: Tx, invoice: Invoice) {
  const receipts = await tx.transaction.findMany({
    where: { invoiceId: invoice.id, voidedAt: null },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  const totalMinor = parseAmountToMinor(invoice.total, invoice.currency);
  const paidMinor = receipts.reduce(
    (sum, r) => sum + parseAmountToMinor(r.amount, invoice.currency),
    0,
  );
  const balance = calculateBalance(totalMinor, paidMinor);
  return { receipts, balance };
}

async function insertReceiptTx(
  tx: Tx,
  invoice: Invoice,
  input: RecordPaymentInput,
  now: Date,
): Promise<PaymentResult> {
  const receivedDate = parseReceivedOn(input.receivedOn, now);
  const note = input.note?.trim() || null;

  const existingByKey = await tx.transaction.findUnique({
    where: { paymentKey: input.paymentKey },
  });

  if (existingByKey) {
    if (existingByKey.invoiceId !== invoice.id) {
      throw new PaymentError(409, "Kunci pembayaran sudah digunakan pada invoice lain.");
    }
    const existingMinor = parseAmountToMinor(existingByKey.amount, invoice.currency);
    const samePayload =
      existingMinor === input.amountMinor &&
      existingByKey.date.getTime() === receivedDate.getTime() &&
      (existingByKey.paymentNote ?? null) === note;

    if (!samePayload) {
      throw new PaymentError(409, "Kunci pembayaran sudah digunakan dengan nominal atau tanggal berbeda.");
    }

    const { balance } = await computeInvoiceBalanceTx(tx, invoice);
    return {
      paymentId: existingByKey.id,
      invoiceId: invoice.id,
      currency: invoice.currency,
      balance,
      status: invoice.status,
      paidAt: invoice.paidAt?.toISOString().split("T")[0] ?? null,
      replayed: true,
    };
  }

  if (invoice.status === "DRAFT") {
    throw new PaymentError(409, "Terbitkan invoice terlebih dahulu sebelum mencatat pembayaran.");
  }

  const { receipts, balance: currentBalance } = await computeInvoiceBalanceTx(tx, invoice);
  const newPaidMinor = currentBalance.paidMinor + input.amountMinor;
  if (newPaidMinor > currentBalance.totalMinor) {
    throw new PaymentError(409, "Nominal melebihi sisa tagihan. Muat ulang saldo invoice.");
  }

  const nextBalance = calculateBalance(currentBalance.totalMinor, newPaidMinor);
  const label = classifyReceiptLabel(receipts.length, newPaidMinor, currentBalance.totalMinor);
  const amountDisplay = minorToAmount(input.amountMinor, invoice.currency);

  const created = await tx.transaction.create({
    data: {
      invoiceId: invoice.id,
      type: "INCOME",
      amount: amountDisplay,
      currency: invoice.currency,
      category: "Pembayaran Invoice",
      description: `${label} Invoice ${invoice.number}`,
      date: receivedDate,
      paymentKey: input.paymentKey,
      paymentNote: note,
    },
  });

  let nextStatus: InvoiceStatus = invoice.status;
  let nextPaidAt: Date | null = null;
  if (nextBalance.remainingMinor === 0) {
    nextStatus = "PAID";
    const allDates = [...receipts.map((r) => r.date), receivedDate];
    nextPaidAt = new Date(Math.max(...allDates.map((d) => d.getTime())));
  }

  await tx.invoice.update({
    where: { id: invoice.id },
    data: { status: nextStatus, paidAt: nextPaidAt },
  });

  return {
    paymentId: created.id,
    invoiceId: invoice.id,
    currency: invoice.currency,
    balance: nextBalance,
    status: nextStatus,
    paidAt: nextPaidAt?.toISOString().split("T")[0] ?? null,
    replayed: false,
  };
}

export function recordPayment(
  invoiceId: string,
  rawInput: RecordPaymentInput,
  now = new Date(),
): Promise<PaymentResult> {
  const input = recordPaymentSchema.parse(rawInput);
  return atomic(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    return insertReceiptTx(tx, invoice, input, now);
  });
}

export function voidPayment(
  invoiceId: string,
  paymentId: string,
  rawReason: string,
  now = new Date(),
): Promise<PaymentResult> {
  const { reason } = voidPaymentSchema.parse({ reason: rawReason });
  return atomic(async (tx) => {
    const invoice = await lockInvoice(tx, invoiceId);
    const receipt = await tx.transaction.findFirst({
      where: { id: paymentId, invoiceId },
    });
    if (!receipt) {
      throw new PaymentError(404, "Catatan pembayaran tidak ditemukan pada invoice ini.");
    }

    if (receipt.voidedAt) {
      const { balance } = await computeInvoiceBalanceTx(tx, invoice);
      return {
        paymentId: receipt.id,
        invoiceId: invoice.id,
        currency: invoice.currency,
        balance,
        status: invoice.status,
        paidAt: invoice.paidAt?.toISOString().split("T")[0] ?? null,
        replayed: true,
      };
    }

    await tx.transaction.update({
      where: { id: receipt.id },
      data: {
        voidedAt: now,
        voidReason: reason,
      },
    });

    const { receipts, balance } = await computeInvoiceBalanceTx(tx, invoice);
    const nextStatus: InvoiceStatus =
      balance.remainingMinor === 0
        ? "PAID"
        : isInvoiceOverdue(invoice, balance.remainingMinor, now)
          ? "OVERDUE"
          : "UNPAID";
    const nextPaidAt =
      balance.remainingMinor === 0 && receipts.length > 0
        ? new Date(Math.max(...receipts.map((r) => r.date.getTime())))
        : null;

    await tx.invoice.update({
      where: { id: invoice.id },
      data: { status: nextStatus, paidAt: nextPaidAt },
    });

    return {
      paymentId: receipt.id,
      invoiceId: invoice.id,
      currency: invoice.currency,
      balance,
      status: nextStatus,
      paidAt: nextPaidAt?.toISOString().split("T")[0] ?? null,
      replayed: false,
    };
  });
}

export async function getInvoicePayments(invoiceId: string, now = new Date()) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      transactions: {
        orderBy: [{ date: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      },
    },
  });
  if (!invoice) {
    throw new PaymentError(404, "Invoice tidak ditemukan.");
  }

  const totalMinor = parseAmountToMinor(invoice.total, invoice.currency);
  const active = invoice.transactions.filter((t) => !t.voidedAt);
  const paidMinor = active.reduce(
    (sum, t) => sum + parseAmountToMinor(t.amount, invoice.currency),
    0,
  );
  const balance = calculateBalance(totalMinor, paidMinor);
  const overdue = isInvoiceOverdue(invoice, balance.remainingMinor, now);

  let cumulativeMinor = 0;
  let activeIndex = 0;
  const payments = invoice.transactions.map((t) => {
    const amountMinor = parseAmountToMinor(t.amount, invoice.currency);
    let label: "DP" | "Cicilan" | "Pelunasan" | "Dibatalkan" = "Dibatalkan";
    if (!t.voidedAt) {
      cumulativeMinor += amountMinor;
      label = classifyReceiptLabel(activeIndex, cumulativeMinor, totalMinor);
      activeIndex++;
    }
    return {
      id: t.id,
      amount: t.amount,
      amountMinor,
      currency: t.currency,
      receivedOn: formatWibDate(t.date),
      note: t.paymentNote,
      label,
      voidedAt: t.voidedAt?.toISOString() ?? null,
      voidReason: t.voidReason,
      createdAt: t.createdAt.toISOString(),
    };
  });

  return {
    invoiceId: invoice.id,
    number: invoice.number,
    currency: invoice.currency,
    status: invoice.status,
    overdue,
    paidAt: invoice.paidAt?.toISOString().split("T")[0] ?? null,
    balance,
    payments,
  };
}

export function setInvoiceStatus(
  id: string,
  status: InvoiceStatus,
): Promise<Prisma.InvoiceGetPayload<{ include: typeof relations }>> {
  return atomic(async (tx) => {
    const previous = await lockInvoice(tx, id);
    if (status === "PAID" && previous.status !== "PAID") {
      throw new PaymentError(
        409,
        "Catat pelunasan melalui form pembayaran untuk mengonfirmasi nominal dan tanggal terima.",
      );
    }
    const activeCount = await tx.transaction.count({
      where: { invoiceId: id, voidedAt: null },
    });
    if (activeCount > 0 && status !== previous.status) {
      throw new PaymentError(
        409,
        "Invoice memiliki penerimaan aktif. Batalkan penerimaan terlebih dahulu untuk mengubah status.",
      );
    }
    return tx.invoice.update({
      where: { id },
      data: { status },
      include: relations,
    });
  });
}

export function deleteInvoice(id: string): Promise<void> {
  return atomic(async (tx) => {
    await lockInvoice(tx, id);
    const historyCount = await tx.transaction.count({ where: { invoiceId: id } });
    if (historyCount > 0) {
      throw new PaymentError(
        409,
        "Invoice yang memiliki riwayat pembayaran tidak dapat dihapus.",
      );
    }
    await tx.invoice.delete({ where: { id } });
  });
}

const relations = { client: true, project: true } as const;

function priceItems(input: { items: Omit<InvoiceItem, "amount">[]; tax: number; discount: number }) {
  const items = input.items.map((item) => ({ ...item, amount: item.quantity * item.rate }));
  const subtotal = calculateSubtotal(items);
  const total = calculateTotal(subtotal, input.tax, input.discount);
  if (!Number.isFinite(total) || input.discount > subtotal + input.tax) {
    throw new PaymentError(400, "Periksa jumlah, tarif, pajak, dan diskon.");
  }
  return { items, subtotal, total };
}

/** Published invoices keep their content, because the client may already hold a copy. */
export function updateDraftInvoice(id: string, input: DraftContent) {
  const { items, subtotal, total } = priceItems(input);
  return atomic(async (tx) => {
    const invoice = await lockInvoice(tx, id);
    if (invoice.status !== "DRAFT") {
      throw new PaymentError(409, "Hanya draf yang bisa diubah. Hapus invoice ini lalu buat yang baru.");
    }
    return tx.invoice.update({
      where: { id },
      data: { ...input, items, subtotal, total },
      include: relations,
    });
  });
}

export interface CreateInvoiceInput {
  clientId: string;
  projectId: string;
  status: InvoiceStatus;
  dueDate: Date;
  items: Omit<InvoiceItem, "amount">[];
  currency: string;
  tax: number;
  discount: number;
}

/**
 * `claimSource` runs in the same transaction as the insert, so a milestone, time entry,
 * or schedule can never be billed twice: throwing there rolls the invoice back.
 */
export function createInvoice(
  input: CreateInvoiceInput,
  claimSource?: (tx: Tx, invoice: Invoice) => Promise<void>,
) {
  const { items, subtotal, total } = priceItems(input);
  const now = new Date();
  return atomic(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: input.projectId } });
    if (!project || !(await tx.client.findUnique({ where: { id: input.clientId } }))) {
      throw new PaymentError(404, "Klien atau proyek tidak ditemukan. Muat ulang daftar invoice.");
    }
    if (project.clientId !== input.clientId) {
      throw new PaymentError(400, "Pilih proyek milik klien ini.");
    }
    const prefix = `INV-${formatWibDate(now).slice(0, 4)}-`;
    const [row] = await tx.$queryRaw<{ next: bigint }[]>`
      SELECT COALESCE(MAX(split_part(number, '-', 3)::bigint), 0) + 1 AS next
      FROM "Invoice" WHERE number ~ ${"^" + prefix + "[0-9]+$"}`;

    const initialStatus: InvoiceStatus = input.status === "PAID" ? "UNPAID" : input.status;
    const invoice = await tx.invoice.create({
      data: {
        ...input,
        status: initialStatus,
        items,
        subtotal,
        total,
        number: prefix + String(row.next).padStart(3, "0"),
        paidAt: null,
      },
      include: relations,
    });
    await claimSource?.(tx, invoice);

    if (input.status === "PAID") {
      const totalMinor = parseAmountToMinor(total, input.currency);
      if (totalMinor > 0) {
        await insertReceiptTx(
          tx,
          invoice,
          {
            amountMinor: totalMinor,
            receivedOn: formatWibDate(now),
            paymentKey: randomUUID(),
            note: "Pelunasan saat pembuatan invoice",
          },
          now,
        );
      } else {
        await tx.invoice.update({
          where: { id: invoice.id },
          data: { status: "PAID", paidAt: todayWibStart(now) },
        });
      }
      return tx.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: relations });
    }

    return invoice;
  });
}
