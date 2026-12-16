import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getWibMonthRange, getWibParts } from "@/lib/services/finance/reportExport";
import { getInvoiceBalances } from "@/lib/services/invoice/balanceQuery";
import { fromMinorUnits } from "@/lib/services/finance/reportExport";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  try {
    const now = new Date();
    const wib = getWibParts(now);
    const monthRange = getWibMonthRange(wib.year, wib.month);
    const thirtyDaysLater = new Date(now.getTime() + 30 * 86_400_000);
    const fourteenDaysLater = new Date(now.getTime() + 14 * 86_400_000);

    const [
      clientsCount,
      activeProjectsCount,
      openInvoices,
      incomeAgg,
      expenseAgg,
      monthlyIncomeAgg,
      monthlyExpenseAgg,
      pipelineAgg,
      expiringDomainsCount,
      dnsIssueDomainsCount,
      upcomingDeadlinesCount,
      recentProjects,
      recentInvoices,
    ] = await Promise.all([
      prisma.client.count(),
      prisma.project.count({ where: { status: { in: ["IN_PROGRESS", "REVIEW", "NEGOTIATION"] } } }),
      prisma.invoice.findMany({
        where: { currency: "IDR", status: { in: ["UNPAID", "SENT", "OVERDUE"] } },
        select: { id: true },
      }),
      prisma.transaction.aggregate({
        where: { currency: "IDR", voidedAt: null, type: "INCOME" },
        _sum: { amount: true },
      }),
      prisma.transaction.aggregate({
        where: { currency: "IDR", voidedAt: null, type: "EXPENSE" },
        _sum: { amount: true },
      }),
      prisma.transaction.aggregate({
        where: {
          currency: "IDR",
          voidedAt: null,
          type: "INCOME",
          date: { gte: monthRange.start, lt: monthRange.endExclusive },
        },
        _sum: { amount: true },
      }),
      prisma.transaction.aggregate({
        where: {
          currency: "IDR",
          voidedAt: null,
          type: "EXPENSE",
          date: { gte: monthRange.start, lt: monthRange.endExclusive },
        },
        _sum: { amount: true },
      }),
      prisma.project.aggregate({
        where: { currency: "IDR" },
        _sum: { value: true },
      }),
      prisma.domain.count({
        where: { expiresAt: { gte: now, lte: thirtyDaysLater } },
      }),
      prisma.domain.count({
        where: { status: { in: ["PENDING", "FAILED"] } },
      }),
      prisma.project.count({
        where: {
          status: { in: ["IN_PROGRESS", "REVIEW", "NEGOTIATION"] },
          deadline: { gte: now, lte: fourteenDaysLater },
        },
      }),
      prisma.project.findMany({
        take: 4,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          clientId: true,
          name: true,
          description: true,
          status: true,
          contractType: true,
          value: true,
          currency: true,
          startDate: true,
          deadline: true,
          createdAt: true,
          client: { select: { name: true, company: true } },
        },
      }),
      prisma.invoice.findMany({
        take: 4,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          number: true,
          clientId: true,
          projectId: true,
          items: true,
          subtotal: true,
          tax: true,
          discount: true,
          total: true,
          currency: true,
          status: true,
          dueDate: true,
          paidAt: true,
          createdAt: true,
          client: { select: { name: true, company: true, email: true } },
          project: { select: { name: true } },
        },
      }),
    ]);

    const balanceIds = Array.from(new Set([...openInvoices.map((i) => i.id), ...recentInvoices.map((i) => i.id)]));
    const balances = await getInvoiceBalances(balanceIds, now);
    let unpaidInvoicesAmountMinor = 0;
    for (const inv of openInvoices) {
      unpaidInvoicesAmountMinor += balances.get(inv.id)?.remainingMinor ?? 0;
    }

    const incomeTotal = incomeAgg._sum.amount ?? 0;
    const expenseTotal = expenseAgg._sum.amount ?? 0;
    const monthlyNetProfit = (monthlyIncomeAgg._sum.amount ?? 0) - (monthlyExpenseAgg._sum.amount ?? 0);

    return NextResponse.json({
      totalClients: clientsCount,
      activeProjectsCount,
      unpaidInvoicesCount: openInvoices.length,
      unpaidInvoicesAmount: fromMinorUnits(unpaidInvoicesAmountMinor, "IDR"),
      netProfitAmount: incomeTotal - expenseTotal,
      monthlyNetProfitAmount: monthlyNetProfit,
      totalPipelineValue: pipelineAgg._sum.value ?? 0,
      expiringDomainsCount,
      dnsIssueDomainsCount,
      upcomingDeadlinesCount,
      recentProjects: recentProjects.map((p) => ({
        ...p,
        clientName: p.client.name,
        clientCompany: p.client.company,
      })),
      recentInvoices: recentInvoices.map((i) => {
        const bal = balances.get(i.id);
        return {
          ...i,
          clientName: i.client.name,
          clientCompany: i.client.company,
          clientEmail: i.client.email ?? "",
          projectName: i.project.name,
          dueDate: i.dueDate.toISOString().split("T")[0],
          paidAmount: bal?.paidAmount ?? (i.status === "PAID" ? i.total : 0),
          remainingAmount: bal?.remainingAmount ?? (i.status === "PAID" ? 0 : i.total),
          paymentState: bal?.paymentState ?? (i.status === "PAID" ? "PAID" : "UNPAID"),
          overdue: bal?.overdue ?? false,
        };
      }),
    });
  } catch (error) {
    console.error("Dashboard query failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json(
      { error: "Gagal memuat ringkasan dashboard. Coba muat ulang halaman." },
      { status: 500 },
    );
  }
}
