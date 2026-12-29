import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getWibMonthRange, getWibParts } from "@/lib/services/finance/reportExport";
import { computeEnrichedBalance } from "@/lib/services/invoice/balanceQuery";

interface DashboardKpiRow {
  clientsCount: number;
  activeProjectsCount: number;
  upcomingDeadlinesCount: number;
  totalPipelineValue: number;
  unpaidInvoicesCount: number;
  unpaidInvoicesAmount: number;
  incomeTotal: number;
  expenseTotal: number;
  monthlyIncomeTotal: number;
  monthlyExpenseTotal: number;
  expiringDomainsCount: number;
  dnsIssueDomainsCount: number;
}

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  try {
    const now = new Date();
    const wib = getWibParts(now);
    const monthRange = getWibMonthRange(wib.year, wib.month);
    const thirtyDaysLater = new Date(now.getTime() + 30 * 86_400_000);
    const fourteenDaysLater = new Date(now.getTime() + 14 * 86_400_000);

    const [kpiRows, recentProjects, recentInvoices] = await Promise.all([
      prisma.$queryRaw<DashboardKpiRow[]>`
        WITH
          tx_agg AS (
            SELECT
              COALESCE(SUM(CASE WHEN "type" = 'INCOME' THEN "amount" ELSE 0 END), 0)::double precision AS income_total,
              COALESCE(SUM(CASE WHEN "type" = 'EXPENSE' THEN "amount" ELSE 0 END), 0)::double precision AS expense_total,
              COALESCE(SUM(CASE WHEN "type" = 'INCOME' AND "date" >= (${monthRange.start}::timestamptz AT TIME ZONE 'UTC') AND "date" < (${monthRange.endExclusive}::timestamptz AT TIME ZONE 'UTC') THEN "amount" ELSE 0 END), 0)::double precision AS monthly_income_total,
              COALESCE(SUM(CASE WHEN "type" = 'EXPENSE' AND "date" >= (${monthRange.start}::timestamptz AT TIME ZONE 'UTC') AND "date" < (${monthRange.endExclusive}::timestamptz AT TIME ZONE 'UTC') THEN "amount" ELSE 0 END), 0)::double precision AS monthly_expense_total
            FROM "Transaction"
            WHERE "currency" = 'IDR' AND "voidedAt" IS NULL
          ),
          proj_agg AS (
            SELECT
              COUNT(*) FILTER (WHERE "status" IN ('IN_PROGRESS', 'REVIEW', 'NEGOTIATION'))::int AS active_projects_count,
              COUNT(*) FILTER (WHERE "status" IN ('IN_PROGRESS', 'REVIEW', 'NEGOTIATION') AND "deadline" >= ${now} AND "deadline" <= ${fourteenDaysLater})::int AS upcoming_deadlines_count,
              COALESCE(SUM(CASE WHEN "currency" = 'IDR' THEN "value" ELSE 0 END), 0)::double precision AS total_pipeline_value
            FROM "Project"
          ),
          dom_agg AS (
            SELECT
              COUNT(*) FILTER (WHERE "expiresAt" >= (${now}::timestamptz AT TIME ZONE 'UTC') AND "expiresAt" <= (${thirtyDaysLater}::timestamptz AT TIME ZONE 'UTC'))::int AS expiring_domains_count,
              COUNT(*) FILTER (WHERE "status" IN ('PENDING', 'FAILED'))::int AS dns_issue_domains_count
            FROM "Domain"
          ),
          inv_paid AS (
            SELECT
              "invoiceId",
              UPPER("currency") AS curr,
              COALESCE(SUM("amount"), 0)::double precision AS paid
            FROM "Transaction"
            WHERE "invoiceId" IS NOT NULL AND "voidedAt" IS NULL AND "type" = 'INCOME'
            GROUP BY "invoiceId", UPPER("currency")
          ),
          inv_agg AS (
            SELECT
              COUNT(*)::int AS unpaid_invoices_count,
              COALESCE(SUM(GREATEST(0, inv."total" - COALESCE(p.paid, 0))), 0)::double precision AS unpaid_invoices_amount
            FROM "Invoice" inv
            LEFT JOIN inv_paid p ON p."invoiceId" = inv."id" AND p.curr = UPPER(inv."currency")
            WHERE inv."currency" = 'IDR' AND inv."status" IN ('UNPAID', 'SENT', 'OVERDUE')
          )
        SELECT
          (SELECT COUNT(*)::int FROM "Client") AS "clientsCount",
          proj_agg.active_projects_count AS "activeProjectsCount",
          proj_agg.upcoming_deadlines_count AS "upcomingDeadlinesCount",
          proj_agg.total_pipeline_value AS "totalPipelineValue",
          inv_agg.unpaid_invoices_count AS "unpaidInvoicesCount",
          inv_agg.unpaid_invoices_amount AS "unpaidInvoicesAmount",
          tx_agg.income_total AS "incomeTotal",
          tx_agg.expense_total AS "expenseTotal",
          tx_agg.monthly_income_total AS "monthlyIncomeTotal",
          tx_agg.monthly_expense_total AS "monthlyExpenseTotal",
          dom_agg.expiring_domains_count AS "expiringDomainsCount",
          dom_agg.dns_issue_domains_count AS "dnsIssueDomainsCount"
        FROM tx_agg, proj_agg, dom_agg, inv_agg
      `,
      prisma.$queryRaw<
        Array<{
          id: string;
          clientId: string;
          name: string;
          description: string | null;
          status: string;
          contractType: string;
          value: number;
          currency: string;
          startDate: Date | null;
          deadline: Date | null;
          createdAt: Date;
          clientName: string;
          clientCompany: string | null;
        }>
      >`
        SELECT
          pr."id", pr."clientId", pr."name", pr."description", pr."status",
          pr."contractType", pr."value", pr."currency", pr."startDate",
          pr."deadline", pr."createdAt",
          c."name" AS "clientName",
          c."company" AS "clientCompany"
        FROM "Project" pr
        JOIN "Client" c ON c."id" = pr."clientId"
        ORDER BY pr."createdAt" DESC
        LIMIT 4
      `,
      prisma.$queryRaw<
        Array<{
          id: string;
          number: string;
          clientId: string;
          projectId: string;
          items: unknown;
          subtotal: number;
          tax: number;
          discount: number;
          total: number;
          currency: string;
          status: string;
          dueDate: Date;
          paidAt: Date | null;
          createdAt: Date;
          clientName: string;
          clientCompany: string | null;
          clientEmail: string | null;
          projectName: string;
          rawPaidAmount: number;
        }>
      >`
        SELECT
          i."id", i."number", i."clientId", i."projectId", i."items",
          i."subtotal", i."tax", i."discount", i."total", i."currency",
          i."status", i."dueDate", i."paidAt", i."createdAt",
          c."name" AS "clientName",
          c."company" AS "clientCompany",
          c."email" AS "clientEmail",
          p."name" AS "projectName",
          COALESCE((
            SELECT SUM(t."amount")::double precision
            FROM "Transaction" t
            WHERE t."invoiceId" = i."id" AND t."voidedAt" IS NULL AND t."type" = 'INCOME' AND UPPER(t."currency") = UPPER(i."currency")
          ), 0)::double precision AS "rawPaidAmount"
        FROM "Invoice" i
        JOIN "Client" c ON c."id" = i."clientId"
        JOIN "Project" p ON p."id" = i."projectId"
        ORDER BY i."createdAt" DESC
        LIMIT 4
      `,
    ]);

    const kpi = kpiRows[0] ?? {
      clientsCount: 0,
      activeProjectsCount: 0,
      upcomingDeadlinesCount: 0,
      totalPipelineValue: 0,
      unpaidInvoicesCount: 0,
      unpaidInvoicesAmount: 0,
      incomeTotal: 0,
      expenseTotal: 0,
      monthlyIncomeTotal: 0,
      monthlyExpenseTotal: 0,
      expiringDomainsCount: 0,
      dnsIssueDomainsCount: 0,
    };

    const incomeTotal = Number(kpi.incomeTotal ?? 0);
    const expenseTotal = Number(kpi.expenseTotal ?? 0);
    const monthlyNetProfit = Number(kpi.monthlyIncomeTotal ?? 0) - Number(kpi.monthlyExpenseTotal ?? 0);

    return NextResponse.json({
      totalClients: Number(kpi.clientsCount ?? 0),
      activeProjectsCount: Number(kpi.activeProjectsCount ?? 0),
      unpaidInvoicesCount: Number(kpi.unpaidInvoicesCount ?? 0),
      unpaidInvoicesAmount: Math.round(Number(kpi.unpaidInvoicesAmount ?? 0)),
      netProfitAmount: incomeTotal - expenseTotal,
      monthlyNetProfitAmount: monthlyNetProfit,
      totalPipelineValue: Number(kpi.totalPipelineValue ?? 0),
      expiringDomainsCount: Number(kpi.expiringDomainsCount ?? 0),
      dnsIssueDomainsCount: Number(kpi.dnsIssueDomainsCount ?? 0),
      upcomingDeadlinesCount: Number(kpi.upcomingDeadlinesCount ?? 0),
      recentProjects,
      recentInvoices: recentInvoices.map((i) => {
        const { rawPaidAmount, clientEmail, ...rest } = i;
        const bal = computeEnrichedBalance(
          i,
          rawPaidAmount > 0 ? [{ amount: Number(rawPaidAmount), currency: i.currency }] : [],
          now,
        );
        return {
          ...rest,
          clientEmail: clientEmail ?? "",
          dueDate: new Date(i.dueDate).toISOString().split("T")[0],
          paidAmount: bal.paidAmount,
          remainingAmount: bal.remainingAmount,
          paymentState: bal.paymentState,
          overdue: bal.overdue,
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
