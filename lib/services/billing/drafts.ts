import { prisma } from "@/lib/db/prisma";
import { getBusinessProfile } from "@/lib/db/business";
import { addDays, formatDate, wibDate } from "@/lib/dates";
import { PaymentError, createInvoice } from "@/lib/services/invoice/payment";
import { addMonths } from "./schedule";

async function defaultDueDate(now: Date) {
  const { invoiceDueDays } = await getBusinessProfile();
  return new Date(addDays(wibDate(now), invoiceDueDays));
}

export async function draftFromMilestone(projectId: string, taskId: string, now = new Date()) {
  const task = await prisma.task.findFirst({ where: { id: taskId, projectId }, include: { project: true } });
  if (!task) throw new PaymentError(404, "Milestone tidak ditemukan pada proyek ini.");
  if (!task.milestone || !task.amount) throw new PaymentError(400, "Isi nominal termin pada milestone ini dulu.");
  if (!task.done) throw new PaymentError(409, "Tandai milestone selesai sebelum membuat tagihannya.");

  return createInvoice(
    {
      clientId: task.project.clientId,
      projectId,
      status: "DRAFT",
      dueDate: await defaultDueDate(now),
      items: [{ id: task.id, description: `${task.project.name}: ${task.title}`, quantity: 1, rate: task.amount }],
      currency: task.project.currency,
      tax: 0,
      discount: 0,
    },
    async (tx, invoice) => {
      const claimed = await tx.task.updateMany({ where: { id: taskId, invoiceId: null }, data: { invoiceId: invoice.id } });
      if (claimed.count !== 1) throw new PaymentError(409, "Milestone ini sudah ditagih. Muat ulang halaman.");
    },
  );
}

export async function draftFromHours(projectId: string, now = new Date()) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { timeEntries: { where: { invoiceId: null }, orderBy: { date: "asc" } } },
  });
  if (!project) throw new PaymentError(404, "Proyek tidak ditemukan.");
  if (!project.hourlyRate) throw new PaymentError(400, "Isi tarif per jam proyek ini dulu.");
  const entries = project.timeEntries;
  if (entries.length === 0) throw new PaymentError(409, "Belum ada jam kerja yang bisa ditagih.");

  const minutes = entries.reduce((sum, entry) => sum + entry.minutes, 0);
  const period = `${formatDate(entries[0].date)} sampai ${formatDate(entries[entries.length - 1].date)}`;
  return createInvoice(
    {
      clientId: project.clientId,
      projectId,
      status: "DRAFT",
      dueDate: await defaultDueDate(now),
      items: [
        {
          id: `jam-${wibDate(now)}`,
          description: `${project.name}: jam kerja ${period}`,
          quantity: Math.round((minutes / 60) * 100) / 100,
          rate: project.hourlyRate,
        },
      ],
      currency: project.currency,
      tax: 0,
      discount: 0,
    },
    async (tx, invoice) => {
      const ids = entries.map((entry) => entry.id);
      const claimed = await tx.timeEntry.updateMany({
        where: { id: { in: ids }, invoiceId: null },
        data: { invoiceId: invoice.id },
      });
      if (claimed.count !== ids.length) throw new PaymentError(409, "Sebagian jam kerja sudah ditagih. Muat ulang halaman.");
    },
  );
}

export async function draftFromRecurring(id: string) {
  const item = await prisma.recurringItem.findUnique({ where: { id }, include: { project: true } });
  if (!item) throw new PaymentError(404, "Jadwal tidak ditemukan.");
  if (item.type !== "INCOME" || !item.project) throw new PaymentError(400, "Jadwal ini bukan tagihan klien.");

  const billingDate = wibDate(item.nextDate);
  const next = addMonths(billingDate, item.intervalMonths, item.dayOfMonth);
  return createInvoice(
    {
      clientId: item.project.clientId,
      projectId: item.project.id,
      status: "DRAFT",
      dueDate: new Date(addDays(billingDate, item.dueInDays)),
      items: [
        {
          id: item.id,
          description: `${item.title} (${formatDate(item.nextDate)} sampai ${formatDate(addDays(next, -1))})`,
          quantity: 1,
          rate: item.amount,
        },
      ],
      currency: item.currency,
      tax: 0,
      discount: 0,
    },
    async (tx) => {
      const claimed = await tx.recurringItem.updateMany({
        where: { id, nextDate: item.nextDate },
        data: { nextDate: new Date(next) },
      });
      if (claimed.count !== 1) throw new PaymentError(409, "Tagihan periode ini sudah dibuat. Muat ulang halaman.");
    },
  );
}

/** Writes the expense on its scheduled date and moves the schedule to the next one. */
export async function recordRecurringExpense(id: string) {
  const item = await prisma.recurringItem.findUnique({ where: { id }, include: { domain: true } });
  if (!item) throw new PaymentError(404, "Jadwal tidak ditemukan.");
  if (item.type !== "EXPENSE") throw new PaymentError(400, "Jadwal ini tagihan klien, bukan biaya.");

  const dueDate = wibDate(item.nextDate);
  // Paid early: the money left today, so the transaction must not carry a future date.
  const paidOn = dueDate < wibDate() ? dueDate : wibDate();
  const next = addMonths(dueDate, item.intervalMonths, item.dayOfMonth);
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.recurringItem.updateMany({
      where: { id, nextDate: item.nextDate },
      data: { nextDate: new Date(next) },
    });
    if (claimed.count !== 1) throw new PaymentError(409, "Biaya periode ini sudah dicatat. Muat ulang halaman.");
    return tx.transaction.create({
      data: {
        type: "EXPENSE",
        amount: item.amount,
        currency: item.currency,
        category: item.category || "Biaya rutin",
        description: item.title,
        date: new Date(paidOn),
      },
    });
  });
}

/** Called by the daily reminder cron. Creates at most one draft per schedule per run. */
export async function createDueRecurringDrafts(now: Date) {
  const due = await prisma.recurringItem.findMany({
    where: {
      type: "INCOME",
      active: true,
      projectId: { not: null },
      nextDate: { lt: new Date(addDays(wibDate(now), 1)) },
    },
    select: { id: true },
  });
  const result = { recurringDrafts: 0, recurringFailed: 0 };
  for (const { id } of due) {
    try {
      await draftFromRecurring(id);
      result.recurringDrafts++;
    } catch (error) {
      if (error instanceof PaymentError && error.status === 409) continue;
      console.error("Recurring draft failed:", error instanceof Error ? error.name : "UnknownError");
      result.recurringFailed++;
    }
  }
  return result;
}
