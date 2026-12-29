import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { draftContentSchema, statusSchema } from "@/lib/services/invoice/input";
import { deleteInvoice, setInvoiceStatus, updateDraftInvoice } from "@/lib/services/invoice/payment";
import { invoiceResponse, paymentFailure } from "@/lib/services/invoice/response";

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await request.json();
    const invoice = body && "items" in body
      ? await updateDraftInvoice(id, draftContentSchema.parse(body))
      : await setInvoiceStatus(id, statusSchema.parse(body).status);
    return NextResponse.json(invoiceResponse(invoice));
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
