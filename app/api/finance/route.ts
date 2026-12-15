import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { getFinancialSummary, getPeriodReport, getWibMonthRange, getWibParts, getWibYearRange } from "@/lib/services/finance/reports";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const includeTransactions = searchParams.get("includeTransactions") === "true";
  const currency = (searchParams.get("currency") || "IDR").toUpperCase();
  const period = searchParams.get("period") || "all";

  try {
    const nowWib = getWibParts(new Date());
    let report;
    if (period === "this_month") {
      const range = getWibMonthRange(nowWib.year, nowWib.month);
      report = await getPeriodReport(range.start, range.endExclusive, currency);
    } else if (period === "this_year") {
      const range = getWibYearRange(nowWib.year);
      report = await getPeriodReport(range.start, range.endExclusive, currency);
    } else {
      report = await getFinancialSummary(undefined, undefined, currency);
    }

    const { transactions, ...summary } = report;
    const data: Record<string, unknown> = { summary };
    if (includeTransactions) {
      data.transactions = transactions;
    }

    return NextResponse.json(data);
  } catch (error) {
    console.error("Failed to fetch finance summary:", error);
    return NextResponse.json({ error: "Gagal mengambil data keuangan" }, { status: 500 });
  }
}
