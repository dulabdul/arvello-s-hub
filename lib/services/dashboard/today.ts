import { prisma } from "@/lib/db/prisma";
import { addDays, daysUntil, formatDate, relativeDay, wibDate } from "@/lib/dates";
import { getOpenInvoices } from "@/lib/services/billing/projection";
import { getWibMonthRange, getWibParts } from "@/lib/services/finance/reportExport";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { invoiceReminderMessage, whatsappUrl } from "@/lib/whatsapp";

const TASK_HORIZON_DAYS = 7;
const DOMAIN_HORIZON_DAYS = 45;
const PROPOSAL_HORIZON_DAYS = 3;

export interface AgendaItem {
  id: string;
  title: string;
  detail: string;
  date: string;
  late: boolean;
  action: { label: string; href: string; external?: boolean };
}

export async function getToday(now = new Date()) {
  const today = wibDate(now);
  const until = (days: number) => new Date(addDays(today, days + 1));
  const { year, month } = getWibParts(now);
  const range = getWibMonthRange(year, month);

  const [totals, openInvoices, drafts, tasks, domains, proposals, expenses, projects] = await Promise.all([
    prisma.transaction.groupBy({
      by: ["currency", "type"],
      where: { voidedAt: null, date: { gte: range.start, lt: range.endExclusive } },
      _sum: { amount: true },
    }),
    getOpenInvoices(),
    prisma.invoice.findMany({
      where: { status: "DRAFT" },
      include: { client: { select: { name: true, company: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.task.findMany({
      where: {
        done: false,
        dueDate: { lt: until(TASK_HORIZON_DAYS) },
        project: { status: { notIn: ["COMPLETED", "CANCELLED"] } },
      },
      include: { project: { select: { id: true, name: true } } },
    }),
    prisma.domain.findMany({
      where: { expiresAt: { lt: until(DOMAIN_HORIZON_DAYS) } },
      select: { id: true, name: true, registrar: true, expiresAt: true },
    }),
    prisma.proposal.findMany({
      where: {
        status: { in: ["SENT", "VIEWED"] },
        revokedAt: null,
        expiresAt: { gte: now, lt: until(PROPOSAL_HORIZON_DAYS) },
      },
      include: { client: { select: { name: true } } },
    }),
    prisma.recurringItem.findMany({
      where: { type: "EXPENSE", active: true, nextDate: { lt: until(TASK_HORIZON_DAYS) } },
    }),
    prisma.project.findMany({
      where: { status: { in: ["IN_PROGRESS", "REVIEW"] } },
      select: {
        id: true,
        name: true,
        deadline: true,
        client: { select: { name: true, company: true } },
        tasks: { select: { done: true } },
      },
      orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
    }),
  ]);

  const agenda: AgendaItem[] = [
    ...openInvoices
      .filter((invoice) => invoice.balance.overdue)
      .map((invoice) => ({
        id: `invoice-${invoice.id}`,
        title: `Tagih ${invoice.client.company || invoice.client.name}`,
        detail: `${invoice.number}, sisa ${formatCurrency(invoice.balance.remainingAmount, invoice.currency)}`,
        date: wibDate(invoice.dueDate),
        late: true,
        action: {
          label: "Ingatkan",
          external: true,
          href: whatsappUrl(
            invoice.client.phone,
            invoiceReminderMessage({
              clientName: invoice.client.name,
              number: invoice.number,
              projectName: invoice.project.name,
              remaining: invoice.balance.remainingAmount,
              currency: invoice.currency,
              dueDate: wibDate(invoice.dueDate),
              overdue: true,
            }),
          ),
        },
      })),
    ...drafts.map((invoice) => ({
      id: `draft-${invoice.id}`,
      title: `Terbitkan ${invoice.number}`,
      detail: `Draf untuk ${invoice.client.company || invoice.client.name}, ${formatCurrency(invoice.total, invoice.currency)}`,
      date: today,
      late: false,
      action: { label: "Periksa", href: `/invoices?invoiceId=${invoice.id}` },
    })),
    ...tasks.map((task) => ({
      id: `task-${task.id}`,
      title: task.title,
      detail: task.project.name,
      date: wibDate(task.dueDate!),
      late: daysUntil(task.dueDate!, now) < 0,
      action: { label: "Buka", href: `/projects/${task.project.id}` },
    })),
    ...domains.map((domain) => ({
      id: `domain-${domain.id}`,
      title: `Perpanjang ${domain.name}`,
      detail: domain.registrar ? `Terdaftar di ${domain.registrar}` : "Registrar belum diisi",
      date: wibDate(domain.expiresAt!),
      late: daysUntil(domain.expiresAt!, now) < 0,
      action: { label: "Buka", href: `/domains/${domain.id}` },
    })),
    ...proposals.map((proposal) => ({
      id: `proposal-${proposal.id}`,
      title: `Tindak lanjuti "${proposal.title}"`,
      detail: `${proposal.client?.name ?? proposal.prospectName ?? "Calon klien"} belum menjawab, tautan hampir berakhir`,
      date: wibDate(proposal.expiresAt!),
      late: false,
      action: { label: "Buka", href: "/proposals" },
    })),
    ...expenses.map((item) => ({
      id: `expense-${item.id}`,
      title: `Bayar ${item.title}`,
      detail: formatCurrency(item.amount, item.currency),
      date: wibDate(item.nextDate),
      late: daysUntil(item.nextDate, now) < 0,
      action: { label: "Catat", href: "/recurring" },
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const sum = (currency: string, type: "INCOME" | "EXPENSE") =>
    totals.find((row) => row.currency === currency && row.type === type)?._sum.amount ?? 0;
  const currencies = ["IDR", ...(totals.some((row) => row.currency === "USD") || openInvoices.some((i) => i.currency === "USD") ? ["USD"] : [])];

  return {
    todayLabel: formatDate(now, "long"),
    agenda: agenda.map((item) => ({ ...item, when: relativeDay(item.date, now) })),
    money: currencies.map((currency) => {
      const open = openInvoices.filter((invoice) => invoice.currency === currency);
      const incoming = sum(currency, "INCOME");
      const outgoing = sum(currency, "EXPENSE");
      return {
        currency,
        incoming,
        outgoing,
        net: incoming - outgoing,
        receivable: open.reduce((total, invoice) => total + invoice.balance.remainingAmount, 0),
        receivableCount: open.length,
      };
    }),
    projects: projects.map(({ tasks: projectTasks, deadline, client, ...project }) => ({
      ...project,
      clientName: client.company || client.name,
      deadline: deadline ? { label: formatDate(deadline), when: relativeDay(deadline, now), late: daysUntil(deadline, now) < 0 } : null,
      done: projectTasks.filter((task) => task.done).length,
      total: projectTasks.length,
    })),
  };
}
