import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { draftFromHours, draftFromMilestone } from "@/lib/services/billing/drafts";
import { paymentFailure } from "@/lib/services/invoice/response";

const billingSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("milestone"), taskId: z.string().min(1) }),
  z.object({ source: z.literal("hours") }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const input = billingSchema.parse(await request.json());
    const invoice =
      input.source === "milestone" ? await draftFromMilestone(id, input.taskId) : await draftFromHours(id);
    return Response.json({ id: invoice.id, number: invoice.number }, { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
