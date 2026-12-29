import { NextResponse } from "next/server";
import { createDueRecurringDrafts } from "@/lib/services/billing/drafts";
import { runDomainReminders } from "@/lib/services/domains/reminders";
import { runInvoiceReminders } from "@/lib/services/invoice/reminders";

/** Called every hour of the day by pg_cron. Every step is safe to repeat, so the next hour retries what failed. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim() || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const steps = { recurring: createDueRecurringDrafts, invoices: runInvoiceReminders, domains: runDomainReminders };
  const results: Record<string, unknown> = {};
  let ok = true;
  for (const [name, run] of Object.entries(steps)) {
    try {
      results[name] = await run(now);
    } catch (error) {
      ok = false;
      results[name] = { failed: true };
      console.error(`Reminder step ${name} failed:`, error instanceof Error ? error.message.slice(0, 200) : "UnknownError");
    }
  }
  return NextResponse.json({ ok, ...results }, { status: ok ? 200 : 500 });
}
