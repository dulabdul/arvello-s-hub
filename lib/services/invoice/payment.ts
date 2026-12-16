import { Invoice, InvoiceStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { calculateSubtotal, calculateTotal, InvoiceItem } from "./calculator";

type Tx = Prisma.TransactionClient;
export class PaymentError extends Error {
  constructor(public status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

async function atomic<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) ||
          !["P2034", "P2002"].includes(error.code) || attempt >= 3) throw error;
    }
  }
}

async function lockInvoice(tx: Tx, id: string) {
  const [invoice] = await tx.$queryRaw<Invoice[]>`
    SELECT * FROM "Invoice" WHERE id = ${id} FOR UPDATE`;
  if (!invoice) throw new PaymentError(404, "Invoice tidak ditemukan. Muat ulang daftar invoice.");
  return invoice;
}

export async function syncIncome(tx: Tx, invoice: Invoice) {
  const where = { invoiceId: invoice.id };
  if (invoice.status !== "PAID") {
    await tx.transaction.deleteMany({ where });
    return;
  }
  if (!invoice.paidAt) throw new PaymentError(409, "Periksa tanggal pembayaran invoice.");
  const data = {
    type: "INCOME" as const,
    amount: invoice.total,
    currency: invoice.currency,
    category: "Pembayaran Invoice",
    description: `Pelunasan Invoice ${invoice.number}`,
    date: invoice.paidAt,
  };
  const existing = await tx.transaction.findFirst({ where });
  if (existing) {
    await tx.transaction.update({ where: { id: existing.id }, data });
  } else {
    await tx.transaction.create({
      data: {
        ...where,
        ...data,
        paymentKey: `legacy:${invoice.id}`,
      },
    });
  }
}

export function setInvoiceStatus(id: string, status: InvoiceStatus): Promise<Prisma.InvoiceGetPayload<{ include: typeof relations }>> {
  return atomic(async tx => {
    const previous = await lockInvoice(tx, id);
    if (previous.status === status) {
      const entry = await tx.transaction.findFirst({ where: { invoiceId: id, voidedAt: null } });
      if (status === "PAID" ? !previous.paidAt || !entry || entry.type !== "INCOME" ||
          entry.amount !== previous.total || entry.currency !== previous.currency : !!entry) {
        throw new PaymentError(409, "Periksa pembayaran dan transaksi terkait sebelum mengubah status.");
      }
      return tx.invoice.findUniqueOrThrow({ where: { id }, include: relations });
    }
    const paidAt = status === "PAID" ? previous.paidAt ?? new Date() : null;
    const invoice = await tx.invoice.update({
      where: { id }, data: { status, paidAt }, include: relations,
    });
    await syncIncome(tx, invoice);
    return invoice;
  });
}

export function deleteInvoice(id: string): Promise<void> {
  return atomic(async tx => {
    await lockInvoice(tx, id);
    await tx.transaction.deleteMany({ where: { invoiceId: id } });
    await tx.invoice.delete({ where: { id } });
  });
}

const relations = { client: true, project: true } as const;

export function createInvoice(input: {
  clientId: string; projectId: string; status: InvoiceStatus; dueDate: Date;
  items: Omit<InvoiceItem, "amount">[]; currency: string; tax: number; discount: number;
}) {
  const items = input.items.map(item => ({ ...item, amount: item.quantity * item.rate }));
  const subtotal = calculateSubtotal(items);
  const total = calculateTotal(subtotal, input.tax, input.discount);
  if (!Number.isFinite(total) || input.discount > subtotal + input.tax) {
    throw new PaymentError(400, "Periksa jumlah, tarif, pajak, dan diskon.");
  }
  return atomic(async tx => {
    const project = await tx.project.findUnique({ where: { id: input.projectId } });
    if (!project || !(await tx.client.findUnique({ where: { id: input.clientId } }))) {
      throw new PaymentError(404, "Klien atau proyek tidak ditemukan. Muat ulang daftar invoice.");
    }
    if (project.clientId !== input.clientId) throw new PaymentError(400, "Pilih proyek milik klien ini.");
    const prefix = `INV-${new Date().getFullYear()}-`;
    const [row] = await tx.$queryRaw<{ next: bigint }[]>`
      SELECT COALESCE(MAX(split_part(number, '-', 3)::bigint), 0) + 1 AS next
      FROM "Invoice" WHERE number ~ ${"^" + prefix + "[0-9]+$"}`;
    const invoice = await tx.invoice.create({
      data: {
        ...input, items, subtotal, total, number: prefix + String(row.next).padStart(3, "0"),
        paidAt: input.status === "PAID" ? new Date() : null,
      },
      include: relations,
    });
    if (invoice.status === "PAID") await syncIncome(tx, invoice);
    return invoice;
  });
}
