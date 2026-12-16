import { prisma } from "@/lib/db/prisma";
import { PaymentError } from "../invoice/payment";
import { Prisma, TransactionType } from "@prisma/client";

export async function getTransactions(limit?: number, startDate?: Date, endDate?: Date, includeVoided = false) {
  const where: Prisma.TransactionWhereInput = includeVoided ? {} : { voidedAt: null };
  if (startDate || endDate) {
    where.date = {};
    if (startDate) where.date.gte = startDate;
    if (endDate) where.date.lte = endDate;
  }
  return await prisma.transaction.findMany({
    where: Object.keys(where).length > 0 ? where : undefined,
    orderBy: { date: 'desc' },
    take: limit,
  });
}

export async function createTransaction(data: {
  type: TransactionType;
  amount: number;
  category: string;
  description?: string;
  date?: Date;
  currency?: "IDR" | "USD";
}) {
  return await prisma.transaction.create({
    data: {
      type: data.type,
      amount: data.amount,
      category: data.category,
      description: data.description,
      date: data.date || new Date(),
      currency: data.currency,
    },
  });
}

export async function updateTransaction(id: string, data: Partial<{
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  date: Date;
}>) {
  await assertManual(id);
  const { type, amount, category, description, date } = data;
  return prisma.transaction.update({
    where: { id, AND: { invoiceId: null } },
    data: { type, amount, category, description, date },
  });
}

async function assertManual(id: string) {
  const entry = await prisma.transaction.findUniqueOrThrow({ where: { id } });
  if (entry.invoiceId !== null) {
    throw new PaymentError(409, "Ubah pembayaran ini melalui invoice terkait.");
  }
}

export async function deleteTransaction(id: string) {
  await assertManual(id);
  return prisma.transaction.delete({ where: { id, AND: { invoiceId: null } } });
}
