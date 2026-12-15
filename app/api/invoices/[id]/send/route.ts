import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { InvoiceMailError, queueInvoiceEmail } from "@/lib/services/invoice/mail";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(req);
  if (denied) return denied;
  const { id } = await context.params;
  const deliveries = await prisma.emailDelivery.findMany({
    where: { sourceId: id, kind: { in: ["INVOICE_SEND", "INVOICE_REMINDER"] } },
    select: {
      id: true,
      key: true,
      kind: true,
      status: true,
      attempts: true,
      errorCode: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });
  return NextResponse.json({ deliveries });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const body = (await req.json().catch(() => ({}))) as {
      recipientEmail?: string;
      resend?: boolean;
    };
    const result = await queueInvoiceEmail(id, {
      recipientEmail: body.recipientEmail,
      resend: Boolean(body.resend),
    });
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    if (error instanceof InvoiceMailError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Failed to queue invoice email:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Gagal mengantrekan pengiriman invoice." }, { status: 500 });
  }
}
