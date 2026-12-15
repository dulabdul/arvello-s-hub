import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getProfile, profileKey } from "@/lib/db/portfolio";
import { profileSchema } from "@/lib/portfolio";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const profile = await getProfile();
  return Response.json(profile ?? { displayName: "", bio: "", email: "", website: "" });
}

export async function PUT(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const result = profileSchema.safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ error: result.error.issues[0].message }, { status: 400 });

  const value = JSON.stringify(result.data);
  await prisma.setting.upsert({
    where: { key: profileKey },
    create: { key: profileKey, value },
    update: { value },
  });
  return Response.json(result.data);
}
