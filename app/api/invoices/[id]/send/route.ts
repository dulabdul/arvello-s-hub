import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { InvoiceMailError, sendInvoiceEmail } from "@/lib/services/invoice/mail";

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
    const { status, errorCode } = await sendInvoiceEmail(id, {
      recipientEmail: body.recipientEmail,
      resend: Boolean(body.resend),
    });
    if (status === "FAILED") {
      const isUnset = errorCode === "EMAIL_CONFIG_MISSING";
      return NextResponse.json(
        { error: isUnset ? "Layanan email belum dipasang. Kirim invoice lewat WhatsApp dulu." : "Layanan email menolak pesan ini. Periksa alamatnya, lalu coba lagi." },
        { status: 502 },
      );
    }
    if (status === "UNCERTAIN") {
      return NextResponse.json({ error: "Email mungkin sudah terkirim, tetapi belum pasti. Tanyakan ke klien sebelum mengirim ulang." }, { status: 502 });
    }
    return NextResponse.json({ status }, { status: status === "SENT" ? 200 : 202 });
  } catch (error) {
    if (error instanceof InvoiceMailError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Failed to send invoice email:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "Email belum dikirim. Coba lagi." }, { status: 500 });
  }
}
