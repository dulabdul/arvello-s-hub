import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { publicationSchema } from "@/lib/portfolio";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { id } = await context.params;
  const result = publicationSchema.safeParse(await request.json().catch(() => null));
  if (!result.success) return Response.json({ error: result.error.issues[0].message }, { status: 400 });

  const { count } = await prisma.project.updateMany({
    where: { id, ...(result.data.isPublished ? { status: "COMPLETED" } : {}) },
    data: result.data,
  });
  if (!count) return Response.json({ error: "Periksa apakah proyek masih ada dan berstatus selesai." }, { status: 409 });
  return Response.json({ isPublished: result.data.isPublished });
}
