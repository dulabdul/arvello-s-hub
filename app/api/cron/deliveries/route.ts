import { NextResponse } from "next/server";
import { processInvoiceMailDeliveries } from "@/lib/services/invoice/mail";

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret?.trim() || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await processInvoiceMailDeliveries(new Date(), { batchSize: 20 });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    console.error("Failed to process email deliveries:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Failed to process deliveries" }, { status: 500 });
  }
}
