import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";

const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Judul tugas wajib diisi").max(200),
  milestone: z.boolean().optional().default(false),
  done: z.boolean().optional().default(false),
  dueDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().nullable(),
  amount: z.number().positive("Nominal termin harus lebih dari 0").optional().nullable(),
});

const patchTaskSchema = z.object({
  taskId: z.string().min(1),
  title: z.string().trim().min(1).max(200).optional(),
  milestone: z.boolean().optional(),
  done: z.boolean().optional(),
  dueDate: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional().nullable(),
  amount: z.number().positive("Nominal termin harus lebih dari 0").optional().nullable(),
});

function parseDate(raw?: string | null): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { id } = await params;

  const project = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!project) {
    return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  }

  const tasks = await prisma.task.findMany({
    where: { projectId: id },
    include: { invoice: { select: { id: true, number: true, status: true } } },
    orderBy: [{ done: "asc" }, { dueDate: "asc" }, { createdAt: "asc" }],
  });

  const total = tasks.length;
  const completed = tasks.filter((t) => t.done).length;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);
  const nextDueTask = tasks.find((t) => !t.done && t.dueDate);

  return NextResponse.json({
    tasks,
    progress: {
      total,
      completed,
      percent,
      nextDueDate: nextDueTask?.dueDate?.toISOString() ?? null,
    },
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { id } = await params;

  const project = await prisma.project.findUnique({ where: { id }, select: { id: true } });
  if (!project) {
    return NextResponse.json({ error: "Proyek tidak ditemukan" }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Input tidak valid" }, { status: 400 });
  }

  const task = await prisma.task.create({
    data: {
      projectId: id,
      title: parsed.data.title,
      milestone: parsed.data.milestone,
      done: parsed.data.done,
      dueDate: parseDate(parsed.data.dueDate) ?? null,
      amount: parsed.data.milestone ? parsed.data.amount : null,
    },
  });

  return NextResponse.json(task, { status: 201 });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { id } = await params;

  const body = await request.json().catch(() => null);
  const parsed = patchTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Input tidak valid" }, { status: 400 });
  }

  const existing = await prisma.task.findFirst({
    where: { id: parsed.data.taskId, projectId: id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Tugas tidak ditemukan pada proyek ini" }, { status: 404 });
  }

  if (existing.invoiceId && parsed.data.amount !== undefined && parsed.data.amount !== existing.amount) {
    return NextResponse.json({ error: "Termin ini sudah ditagih. Ubah nominalnya di invoice." }, { status: 409 });
  }

  const updated = await prisma.task.update({
    where: { id: existing.id },
    data: {
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.milestone !== undefined ? { milestone: parsed.data.milestone } : {}),
      ...(parsed.data.done !== undefined ? { done: parsed.data.done } : {}),
      ...(parsed.data.dueDate !== undefined ? { dueDate: parseDate(parsed.data.dueDate) } : {}),
      ...(parsed.data.amount !== undefined ? { amount: parsed.data.amount } : {}),
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireSession(request);
  if (denied) return denied;
  const { id } = await params;
  const taskId = new URL(request.url).searchParams.get("taskId");
  if (!taskId) {
    return NextResponse.json({ error: "taskId wajib diisi" }, { status: 400 });
  }

  const deleted = await prisma.task.deleteMany({
    where: { id: taskId, projectId: id },
  });
  if (deleted.count === 0) {
    return NextResponse.json({ error: "Tugas tidak ditemukan" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
