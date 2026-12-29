import { requireSession } from "@/lib/auth";
import { recordRecurringExpense } from "@/lib/services/billing/drafts";
import { paymentFailure } from "@/lib/services/invoice/response";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const transaction = await recordRecurringExpense(id);
    return Response.json({ id: transaction.id }, { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
