import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { z } from "zod";

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  company: z.string().optional().nullable(),
  email: z.string().email("Format email tidak valid").optional().or(z.literal("")),
  phone: z.string().optional().nullable(),
  leadSource: z.string().max(120).optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { id } = await params;
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      invoices: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          number: true,
          total: true,
          currency: true,
          status: true,
          dueDate: true,
          paidAt: true,
          project: { select: { name: true } },
        },
      },
      projects: {
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, status: true, value: true, currency: true },
      },
    },
  });
  if (!client) {
    return NextResponse.json({ error: "Klien tidak ditemukan" }, { status: 404 });
  }
  return NextResponse.json(client);
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await request.json();
    const validated = updateSchema.parse(body);

    try {
      const updated = await prisma.client.update({
        where: { id },
        data: validated,
      });
      return NextResponse.json(updated);
    } catch {
      return NextResponse.json({ error: "Klien tidak ditemukan" }, { status: 404 });
    }
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Gagal memperbarui klien" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(_request);
  if (denied) return denied;
  const { id } = await params;
  const [hasInvoices, hasProjects] = await Promise.all([
    prisma.invoice.count({ where: { clientId: id } }),
    prisma.project.count({ where: { clientId: id } }),
  ]);
  if (hasInvoices > 0 || hasProjects > 0) {
    return NextResponse.json(
      { error: "Klien yang memiliki proyek, invoice, atau riwayat pembayaran tidak dapat dihapus." },
      { status: 409 },
    );
  }
  try {
    await prisma.client.delete({ where: { id } });
  } catch {
    return NextResponse.json(
      { error: "Klien tidak dapat dihapus karena masih memiliki data terkait." },
      { status: 409 },
    );
  }
  return NextResponse.json({ success: true });
}
