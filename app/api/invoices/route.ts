import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { createInvoice } from "@/lib/services/invoice/payment";
import { getInvoiceBalances } from "@/lib/services/invoice/balanceQuery";
import { invoiceResponse, paymentFailure } from "@/lib/services/invoice/response";

const itemSchema = z.object({
  id: z.string(),
  description: z.string().min(1, "Deskripsi item wajib diisi"),
  quantity: z.number().positive(),
  rate: z.number().nonnegative(),
});

const invoiceSchema = z.object({
  clientId: z.string().min(1, "Klien wajib dipilih"),
  projectId: z.string().min(1, "Proyek wajib dipilih"),
  dueDate: z.string().date("Periksa tanggal jatuh tempo.").pipe(z.coerce.date()),
  currency: z.enum(["IDR", "USD"]).default("IDR"),
  tax: z.number().nonnegative().default(0),
  discount: z.number().nonnegative().default(0),
  items: z.array(itemSchema).min(1, "Minimal 1 item invoice"),
  status: z.enum(["DRAFT", "SENT", "UNPAID", "PAID", "OVERDUE"]).default("UNPAID"),
});

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const invoices = await prisma.invoice.findMany({
      include: { client: true, project: true },
      orderBy: { createdAt: "desc" },
    });
    const balances = await getInvoiceBalances(invoices.map((i) => i.id));
    return NextResponse.json(invoices.map((i) => invoiceResponse(i, balances.get(i.id))));
  } catch (error) {
    return paymentFailure(error);
  }
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const invoice = await createInvoice(invoiceSchema.parse(await request.json()));
    return NextResponse.json(invoiceResponse(invoice), { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
