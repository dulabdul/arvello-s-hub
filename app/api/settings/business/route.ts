import { requireSession } from "@/lib/auth";
import { businessProfileSchema } from "@/lib/business";
import { businessProfileKey, getBusinessProfile } from "@/lib/db/business";
import { prisma } from "@/lib/db/prisma";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  return Response.json(await getBusinessProfile());
}

export async function PUT(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const result = businessProfileSchema.safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ error: result.error.issues[0].message }, { status: 400 });

  const value = JSON.stringify(result.data);
  await prisma.setting.upsert({
    where: { key: businessProfileKey },
    create: { key: businessProfileKey, value },
    update: { value },
  });
  return Response.json(result.data);
}
