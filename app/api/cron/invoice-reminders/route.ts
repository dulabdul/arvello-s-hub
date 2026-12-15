import { NextResponse } from "next/server";
import { scheduleInvoiceReminders } from "@/lib/services/invoice/mail";

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim() || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await scheduleInvoiceReminders(new Date());
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Failed to schedule invoice reminders:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Failed to schedule invoice reminders" }, { status: 500 });
  }
}
