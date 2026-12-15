import { requireSession } from "@/lib/auth";
import { paymentFailure } from "@/lib/services/invoice/response";
import { NextResponse } from "next/server";
import { deleteTransaction } from "@/lib/services/finance/transactions";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    await deleteTransaction(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return paymentFailure(error);
  }
}
