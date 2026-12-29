import { daysUntil, formatDate, relativeDay, wibDate } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import { getInvoiceBalances } from "@/lib/services/invoice/balanceQuery";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { fromMinorUnits } from "@/lib/services/finance/reportExport";
import { notifyOps, type Notify, type OpsEvent } from "@/lib/services/notify/ops";

/** Days before the due date that get a reminder: 3, the day itself, 3 late, then every week it stays unpaid. */
export function isReminderDay(daysLeft: number): boolean {
  return daysLeft === 3 || daysLeft === 0 || daysLeft === -3 || (daysLeft < 0 && daysLeft % 7 === 0);
}

function reminderTitle(number: string, dueDate: Date, now: Date): string {
  const daysLeft = daysUntil(dueDate, now);
  if (daysLeft < 0) return `🚨 Invoice ${number} ${relativeDay(dueDate, now)}`;
  return `⏰ Invoice ${number} jatuh tempo ${relativeDay(dueDate, now)}`;
}

export async function runInvoiceReminders(now = new Date(), { notify = notifyOps }: { notify?: Notify } = {}) {
  const invoices = await prisma.invoice.findMany({
    where: { status: { in: ["SENT", "UNPAID", "OVERDUE"] } },
    include: { client: { select: { name: true, company: true } }, project: { select: { name: true } } },
    orderBy: { dueDate: "asc" },
  });
  const balances = await getInvoiceBalances(invoices.map(({ id }) => id), now);
  const unpaid = invoices.filter(({ id }) => (balances.get(id)?.remainingMinor ?? 0) > 0);

  const late = unpaid.filter((invoice) => invoice.status !== "OVERDUE" && daysUntil(invoice.dueDate, now) < 0);
  const { count: overdueUpdated } = await prisma.invoice.updateMany({
    where: { id: { in: late.map(({ id }) => id) }, status: { in: ["SENT", "UNPAID"] } },
    data: { status: "OVERDUE" },
  });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const events = unpaid
    .filter((invoice) => isReminderDay(daysUntil(invoice.dueDate, now)))
    .map((invoice): OpsEvent => {
      const { client, currency, dueDate, id, number, project } = invoice;
      const remaining = fromMinorUnits(balances.get(id)!.remainingMinor, currency);
      const isPartlyPaid = remaining !== invoice.total;
      return {
        id: `invoice:${id}:${wibDate(dueDate)}:${daysUntil(dueDate, now)}`,
        kind: "invoice_reminder",
        title: reminderTitle(number, dueDate, now),
        fields: [
          ["Klien", client.company ? `${client.name} (${client.company})` : client.name],
          ["Untuk", project.name],
          ["Sisa tagihan", `${formatCurrency(remaining, currency)}${isPartlyPaid ? ` dari ${formatCurrency(invoice.total, currency)}` : ""}`],
          ["Jatuh tempo", formatDate(dueDate, "long")],
        ],
        url: `${appUrl}/invoices/${id}/whatsapp`,
      };
    });

  return { overdueUpdated, reminders: events.length, telegram: await notify(events) };
}
