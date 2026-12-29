import { requireSession } from "@/lib/auth";
import { draftFromRecurring } from "@/lib/services/billing/drafts";
import { paymentFailure } from "@/lib/services/invoice/response";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const invoice = await draftFromRecurring(id);
    return Response.json({ id: invoice.id, number: invoice.number }, { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
