import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { recurringData, recurringSchema } from "@/lib/services/billing/recurring";
import { paymentFailure } from "@/lib/services/invoice/response";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const items = await prisma.recurringItem.findMany({
    include: {
      project: { select: { id: true, name: true, client: { select: { name: true } } } },
      domain: { select: { id: true, name: true } },
    },
    orderBy: [{ active: "desc" }, { nextDate: "asc" }],
  });
  return Response.json(items);
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const data = await recurringData(recurringSchema.parse(await request.json()));
    return Response.json(await prisma.recurringItem.create({ data }), { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
