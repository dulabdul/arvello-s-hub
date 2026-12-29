import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { daysUntil } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import { fromMinorUnits } from "@/lib/services/finance/reportExport";
import { getInvoiceBalances } from "@/lib/services/invoice/balanceQuery";
import { invoiceReminderMessage, whatsappUrl } from "@/lib/whatsapp";

/** The link in a Telegram reminder: opens the client's WhatsApp chat with the message written. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession(req);
  if (denied) return denied;
  const { id } = await params;
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { client: { select: { name: true, phone: true } }, project: { select: { name: true } } },
  });
  const remainingMinor = invoice ? (await getInvoiceBalances([id])).get(id)?.remainingMinor ?? 0 : 0;
  if (!invoice || invoice.status === "DRAFT" || remainingMinor <= 0) {
    return new NextResponse(null, { status: 307, headers: { Location: "/invoices" } });
  }

  const message = invoiceReminderMessage({
    clientName: invoice.client.name,
    number: invoice.number,
    projectName: invoice.project.name,
    remaining: fromMinorUnits(remainingMinor, invoice.currency),
    currency: invoice.currency,
    dueDate: invoice.dueDate.toISOString(),
    overdue: daysUntil(invoice.dueDate) < 0,
  });
  return NextResponse.redirect(whatsappUrl(invoice.client.phone, message));
}
