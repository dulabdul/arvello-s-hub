import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { resolvePeriod } from "@/lib/services/finance/period";
import { getPeriodReport } from "@/lib/services/finance/reports";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const includeTransactions = searchParams.get("includeTransactions") === "true";
  const currency = (searchParams.get("currency") || "IDR").toUpperCase();
  const { period, from, to } = Object.fromEntries(searchParams);

  try {
    const { start, endExclusive } = resolvePeriod({ period, from, to });
    const { transactions, ...summary } = await getPeriodReport(start, endExclusive, currency);
    return NextResponse.json({ summary, ...(includeTransactions && { transactions }) });
  } catch (error) {
    console.error("Failed to fetch finance summary:", error);
    return NextResponse.json({ error: "Gagal mengambil data keuangan" }, { status: 500 });
  }
}
