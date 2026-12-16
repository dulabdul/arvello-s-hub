import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getInvoicePayments, recordPayment } from "@/lib/services/invoice/payment";
import { paymentFailure } from "@/lib/services/invoice/response";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    return NextResponse.json(await getInvoicePayments(id));
  } catch (error) {
    return paymentFailure(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await request.json();
    const result = await recordPayment(id, body);
    return NextResponse.json(result, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
