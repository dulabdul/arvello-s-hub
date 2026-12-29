import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { z } from "zod";
import { PROJECT_STATUS_MAP } from "@/types/status";

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  status: z.enum(["LEAD", "NEGOTIATION", "IN_PROGRESS", "REVIEW", "COMPLETED", "CANCELLED"]).optional(),
  contractType: z.enum(["FIXED", "HOURLY"]).optional(),
  value: z.number().nonnegative().optional(),
  currency: z.enum(["IDR", "USD"]).optional(),
  hourlyRate: z.number().positive().optional().nullable(),
  startDate: z.string().optional().nullable(),
  deadline: z.string().optional().nullable(),
});

class CurrencyLockedError extends Error {
  message = "Mata uang tidak bisa diganti karena proyek ini sudah punya invoice.";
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

    const updateData: Record<string, unknown> = { ...validated };
    for (const key of ["startDate", "deadline"] as const) {
      const value = validated[key];
      if (value !== undefined) updateData[key] = value ? new Date(value) : null;
    }
    if (validated.status && validated.status !== "COMPLETED") {
      updateData.isPublished = false;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.project.findUnique({
        where: { id },
        select: { id: true, status: true, currency: true, _count: { select: { invoices: true } } },
      });
      if (!existing) return null;
      if (validated.currency && validated.currency !== existing.currency && existing._count.invoices > 0) {
        throw new CurrencyLockedError();
      }

      const project = await tx.project.update({
        where: { id },
        data: updateData,
        include: { client: true },
      });

      if (validated.status && validated.status !== existing.status) {
        await tx.projectActivity.create({
          data: {
            projectId: id,
            message: `Status berubah dari ${PROJECT_STATUS_MAP[existing.status].label} menjadi ${PROJECT_STATUS_MAP[validated.status].label}`,
          },
        });
      }

      return project;
    });

    if (!updated) {
      return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json({
      ...updated,
      clientName: updated.client.name,
      clientCompany: updated.client.company,
    });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    if (error instanceof CurrencyLockedError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    return NextResponse.json({ error: "Gagal memperbarui proyek" }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(_request);
  if (denied) return denied;
  const { id } = await params;
  const hasInvoices = await prisma.invoice.count({ where: { projectId: id } });
  if (hasInvoices > 0) {
    return NextResponse.json(
      { error: "Proyek yang memiliki invoice atau riwayat pembayaran tidak dapat dihapus." },
      { status: 409 },
    );
  }
  try {
    await prisma.project.delete({ where: { id } });
  } catch {
    return NextResponse.json(
      { error: "Proyek tidak dapat dihapus karena masih memiliki data terkait." },
      { status: 409 },
    );
  }
  return NextResponse.json({ success: true });
}
