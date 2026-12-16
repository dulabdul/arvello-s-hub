import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { voidPayment, voidPaymentSchema } from "@/lib/services/invoice/payment";
import { paymentFailure } from "@/lib/services/invoice/response";

type Context = { params: Promise<{ id: string; paymentId: string }> };

export async function POST(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id, paymentId } = await params;
    const body = voidPaymentSchema.parse(await request.json());
    const result = await voidPayment(id, paymentId, body.reason);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return paymentFailure(error);
  }
}
