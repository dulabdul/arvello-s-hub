import { prisma } from "@/lib/db/prisma";
import { wibDate } from "@/lib/dates";
import { computeEnrichedBalance } from "@/lib/services/invoice/balanceQuery";
import { projectCashFlow } from "./schedule";

export async function getOpenInvoices(currency?: string) {
  const invoices = await prisma.invoice.findMany({
    where: { status: { in: ["SENT", "UNPAID", "OVERDUE"] }, ...(currency ? { currency } : {}) },
    include: {
      client: { select: { id: true, name: true, company: true, phone: true } },
      project: { select: { id: true, name: true } },
      transactions: { where: { voidedAt: null, type: "INCOME" }, select: { amount: true, currency: true } },
    },
    orderBy: { dueDate: "asc" },
  });
  return invoices
    .map((invoice) => ({ ...invoice, balance: computeEnrichedBalance(invoice, invoice.transactions) }))
    .filter((invoice) => invoice.balance.remainingAmount > 0);
}

export async function getCashFlowProjection(currency: string, months = 3) {
  const [invoices, recurring] = await Promise.all([
    getOpenInvoices(currency),
    prisma.recurringItem.findMany({ where: { active: true, currency } }),
  ]);
  const rows = projectCashFlow({
    today: wibDate(),
    months,
    receivables: invoices.map((invoice) => ({
      dueDate: wibDate(invoice.dueDate),
      amount: invoice.balance.remainingAmount,
    })),
    recurring: recurring.map((item) => ({ ...item, nextDate: wibDate(item.nextDate) })),
  });
  return { rows, hasSchedules: recurring.length > 0 };
}
