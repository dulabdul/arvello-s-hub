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
  currency: z.enum(["IDR", "USD"]).default("IDR"),
  hourlyRate: z.number().positive().optional().nullable(),
  startDate: z.string().optional().nullable(),
  deadline: z.string().optional().nullable(),
});

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;

  const lite = new URL(request.url).searchParams.get("lite") === "1";
  if (lite) {
    const projects = await prisma.project.findMany({
      select: {
        id: true,
        clientId: true,
        name: true,
        value: true,
        currency: true,
        status: true,
        client: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(projects.map(({ client, ...project }) => ({ ...project, clientName: client.name })));
  }

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      clientId: string;
      name: string;
      description: string | null;
      status: string;
      contractType: string;
      value: number;
      hourlyRate: number | null;
      currency: string;
      proposalId: string | null;
      isPublished: boolean;
      publicSummary: string | null;
      stack: string[];
      caseStudy: string | null;
      demoUrl: string | null;
      repoUrl: string | null;
      startDate: Date | null;
      deadline: Date | null;
      createdAt: Date;
      updatedAt: Date;
      clientName: string;
      clientCompany: string | null;
      billedAmount: number;
      paidAmount: number;
      remainingAmount: number;
      invoiceCount: number;
      defaultInvoiceId: string | null;
    }>
  >`
    WITH inv_paid AS (
      SELECT "invoiceId", COALESCE(SUM("amount"), 0)::double precision AS paid
      FROM "Transaction"
      WHERE "invoiceId" IS NOT NULL AND "voidedAt" IS NULL AND "type" = 'INCOME'
      GROUP BY "invoiceId"
    ),
    proj_inv AS (
      SELECT
        inv."projectId",
        COALESCE(SUM(inv."total"), 0)::double precision AS billed_amount,
        COALESCE(SUM(LEAST(inv."total", COALESCE(p.paid, 0))), 0)::double precision AS paid_amount,
        COALESCE(SUM(GREATEST(0, inv."total" - COALESCE(p.paid, 0))), 0)::double precision AS remaining_amount,
        COUNT(inv."id")::int AS invoice_count,
        (ARRAY_AGG(inv."id" ORDER BY inv."createdAt" DESC))[1] AS default_invoice_id
      FROM "Invoice" inv
      LEFT JOIN inv_paid p ON p."invoiceId" = inv."id"
      WHERE inv."status" <> 'DRAFT'
      GROUP BY inv."projectId"
    )
    SELECT
      pr."id", pr."clientId", pr."name", pr."description", pr."status",
      pr."contractType", pr."value", pr."hourlyRate", pr."currency", pr."proposalId",
      pr."isPublished", pr."publicSummary", pr."stack", pr."caseStudy",
      pr."demoUrl", pr."repoUrl", pr."startDate", pr."deadline",
      pr."createdAt", pr."updatedAt",
      c."name" AS "clientName",
      c."company" AS "clientCompany",
      COALESCE(pi.billed_amount, 0)::double precision AS "billedAmount",
      COALESCE(pi.paid_amount, 0)::double precision AS "paidAmount",
      COALESCE(pi.remaining_amount, 0)::double precision AS "remainingAmount",
      COALESCE(pi.invoice_count, 0)::int AS "invoiceCount",
      pi.default_invoice_id AS "defaultInvoiceId"
    FROM "Project" pr
    JOIN "Client" c ON c."id" = pr."clientId"
    LEFT JOIN proj_inv pi ON pi."projectId" = pr."id"
    ORDER BY pr."createdAt" DESC
  `;

  const mapped = rows.map((p) => {
    const billedAmount = Number(p.billedAmount ?? 0);
    const paidAmount = Number(p.paidAmount ?? 0);
    const remainingAmount = Number(p.remainingAmount ?? 0);
    return {
      ...p,
      billedAmount,
      paidAmount,
      remainingAmount,
      unbilledAmount: Math.max(0, p.value - billedAmount),
      overbilledAmount: Math.max(0, billedAmount - p.value),
      invoiceCount: Number(p.invoiceCount ?? 0),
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
        hourlyRate: validated.contractType === "HOURLY" ? validated.hourlyRate : null,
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
