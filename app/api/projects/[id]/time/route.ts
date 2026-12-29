import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { paymentFailure } from "@/lib/services/invoice/response";

const entrySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pilih tanggal kerja."),
  minutes: z.number().int().min(1, "Isi lama kerja.").max(24 * 60, "Maksimal 24 jam per catatan."),
  note: z.string().trim().max(300).optional(),
});

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const { date, minutes, note } = entrySchema.parse(await request.json());
    const entry = await prisma.timeEntry.create({
      data: { projectId: id, date: new Date(date), minutes, note: note || null },
    });
    return Response.json(entry, { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { id } = await params;
  const entryId = new URL(request.url).searchParams.get("entryId") ?? "";
  const deleted = await prisma.timeEntry.deleteMany({ where: { id: entryId, projectId: id, invoiceId: null } });
  if (deleted.count === 0) {
    return Response.json({ error: "Catatan jam ini tidak ada atau sudah ditagih." }, { status: 409 });
  }
  return Response.json({ success: true });
}
