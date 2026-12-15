import { NextResponse } from "next/server";
import { runDomainReminderDigest } from "@/lib/services/domains/reminders";

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim() || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runDomainReminderDigest(new Date());
    return NextResponse.json({
      success: true,
      queued: result.queued,
      alertCount: result.alertCount,
      summary: result.summary,
    });
  } catch (error) {
    console.error("Domain reminder digest failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error saat memproses pengingat domain",
      },
      { status: 500 },
    );
  }
}
