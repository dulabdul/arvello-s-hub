import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { z } from "zod";

const projectSchema = z.object({
  clientId: z.string().min(1, "Klien wajib dipilih"),
  name: z.string().min(1, "Nama proyek wajib diisi"),
  description: z.string().optional().nullable(),
  status: z.enum(["LEAD", "NEGOTIATION", "IN_PROGRESS", "REVIEW", "COMPLETED", "CANCELLED"]).default("LEAD"),
  contractType: z.enum(["FIXED", "HOURLY"]).default("FIXED"),
  value: z.number().nonnegative().default(0),
  startDate: z.string().optional().nullable(),
  deadline: z.string().optional().nullable(),
});

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const [projects, invoices, receipts] = await Promise.all([
    prisma.project.findMany({
      include: { client: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.invoice.findMany({
      where: { status: { not: "DRAFT" } },
      select: { id: true, projectId: true, total: true, currency: true },
    }),
    prisma.transaction.findMany({
      where: { invoiceId: { not: null }, voidedAt: null, type: "INCOME" },
      select: { invoiceId: true, amount: true, currency: true },
    }),
  ]);

  const paidByInvoice = new Map<string, number>();
  for (const r of receipts) {
    if (!r.invoiceId) continue;
    paidByInvoice.set(r.invoiceId, (paidByInvoice.get(r.invoiceId) ?? 0) + r.amount);
  }

  const aggByProject = new Map<
    string,
    { billedAmount: number; paidAmount: number; remainingAmount: number; invoiceCount: number; defaultInvoiceId: string | null }
  >();

  for (const inv of invoices) {
    const entry = aggByProject.get(inv.projectId) ?? {
      billedAmount: 0,
      paidAmount: 0,
      remainingAmount: 0,
      invoiceCount: 0,
      defaultInvoiceId: null,
    };
    const paid = Math.min(inv.total, paidByInvoice.get(inv.id) ?? 0);
    entry.billedAmount += inv.total;
    entry.paidAmount += paid;
    entry.remainingAmount += Math.max(0, inv.total - paid);
    entry.invoiceCount += 1;
    if (!entry.defaultInvoiceId) entry.defaultInvoiceId = inv.id;
    aggByProject.set(inv.projectId, entry);
  }

  const mapped = projects.map((p) => {
    const agg = aggByProject.get(p.id) ?? {
      billedAmount: 0,
      paidAmount: 0,
      remainingAmount: 0,
      invoiceCount: 0,
      defaultInvoiceId: null,
    };
    return {
      ...p,
      clientName: p.client.name,
      clientCompany: p.client.company,
      billedAmount: agg.billedAmount,
      paidAmount: agg.paidAmount,
      remainingAmount: agg.remainingAmount,
      unbilledAmount: Math.max(0, p.value - agg.billedAmount),
      overbilledAmount: Math.max(0, agg.billedAmount - p.value),
      invoiceCount: agg.invoiceCount,
      defaultInvoiceId: agg.defaultInvoiceId,
    };
  });

  return NextResponse.json(mapped);
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const validated = projectSchema.parse(body);

    const client = await prisma.client.findUnique({ where: { id: validated.clientId } });
    if (!client) {
      return NextResponse.json({ error: "Klien tidak ditemukan" }, { status: 404 });
    }

    const newProject = await prisma.project.create({
      data: {
        ...validated,
        startDate: validated.startDate ? new Date(validated.startDate) : null,
        deadline: validated.deadline ? new Date(validated.deadline) : null,
      },
      include: { client: true }
    });

    return NextResponse.json({
      ...newProject,
      clientName: newProject.client.name,
      clientCompany: newProject.client.company
    }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json({ error: "Gagal menyimpan proyek" }, { status: 500 });
  }
}
