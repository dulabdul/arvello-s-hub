import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { recurringData, recurringSchema } from "@/lib/services/billing/recurring";
import { paymentFailure } from "@/lib/services/invoice/response";

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const data = await recurringData(recurringSchema.parse(await request.json()));
    return Response.json(await prisma.recurringItem.update({ where: { id }, data }));
  } catch (error) {
    return paymentFailure(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    await prisma.recurringItem.delete({ where: { id } });
    return Response.json({ success: true });
  } catch (error) {
    return paymentFailure(error);
  }
}
