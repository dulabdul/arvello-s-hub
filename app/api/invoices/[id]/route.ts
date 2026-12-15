import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { deleteInvoice, setInvoiceStatus } from "@/lib/services/invoice/payment";
import { invoiceResponse, paymentFailure } from "@/lib/services/invoice/response";

const updateStatusSchema = z.object({
  status: z.enum(["DRAFT", "SENT", "UNPAID", "PAID", "OVERDUE"]),
});

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const { status } = updateStatusSchema.parse(await request.json());
    return NextResponse.json(invoiceResponse(await setInvoiceStatus(id, status)));
  } catch (error) {
    return paymentFailure(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    await deleteInvoice((await params).id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return paymentFailure(error);
  }
}
