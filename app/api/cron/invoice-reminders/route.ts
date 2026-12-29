import { NextResponse } from "next/server";
import { createDueRecurringDrafts } from "@/lib/services/billing/drafts";
import { scheduleInvoiceReminders } from "@/lib/services/invoice/mail";

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim() || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();
    const recurring = await createDueRecurringDrafts(now);
    const result = await scheduleInvoiceReminders(now);
    return NextResponse.json({ ok: true, ...result, ...recurring });
  } catch (error) {
    console.error("Failed to schedule invoice reminders:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Failed to schedule invoice reminders" }, { status: 500 });
  }
}
