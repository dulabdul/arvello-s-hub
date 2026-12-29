import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { updateProposalSchema, withItemTotal } from "@/lib/services/proposal/input";
import {
  decideProposal,
  ProposalError,
  publishProposal,
} from "@/lib/services/proposal/decision";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const params = await context.params;
    const proposal = await prisma.proposal.findUnique({
      where: { id: params.id },
      include: {
        client: {
          select: { name: true, company: true, phone: true }
        }
      }
    });

    if (!proposal) {
      return NextResponse.json(
        { error: "Proposal tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json(proposal);
  } catch (error) {
    console.error("Error fetching proposal:", error);
    return NextResponse.json(
      { error: "Proposal gagal dimuat." },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const params = await context.params;
    const parsed = updateProposalSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    const { status, revokedAt, ...fields } = withItemTotal(parsed.data);

    const existing = await prisma.proposal.findUnique({
      where: { id: params.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Proposal tidak ditemukan." }, { status: 404 });
    }

    const isFinal = existing.status === "ACCEPTED" || existing.status === "REJECTED";
    if (isFinal && status && status !== existing.status) {
      return NextResponse.json(
        { error: "Keputusan proposal sudah final dan tidak dapat diubah." },
        { status: 409 },
      );
    }

    if (
      (status === "ACCEPTED" || status === "REJECTED") &&
      existing.status !== status
    ) {
      const action = status === "ACCEPTED" ? "ACCEPT" : "REJECT";
      await decideProposal(existing.token, action);
      const updated = await prisma.proposal.findUniqueOrThrow({ where: { id: params.id } });
      return NextResponse.json(updated);
    }

    if (isFinal && Object.values(fields).some((value) => value !== undefined)) {
      return NextResponse.json({ error: "Isi proposal yang sudah diputuskan tidak dapat diubah." }, { status: 409 });
    }

    const dataToUpdate = {
      ...fields,
      ...(revokedAt !== undefined ? { revokedAt: revokedAt ? new Date(revokedAt) : null } : {}),
    };

    if (Object.keys(dataToUpdate).length > 0) {
      await prisma.proposal.update({
        where: { id: params.id },
        data: dataToUpdate,
      });
    }

    if (status === "SENT") {
      const published = await publishProposal(params.id);
      return NextResponse.json(published);
    }

    if (status !== undefined && status !== existing.status) {
      const updated = await prisma.proposal.update({
        where: { id: params.id },
        data: { status: status },
      });
      return NextResponse.json(updated);
    }

    const current = await prisma.proposal.findUniqueOrThrow({ where: { id: params.id } });
    return NextResponse.json(current);
  } catch (error) {
    if (error instanceof ProposalError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error updating proposal:", error);
    return NextResponse.json(
      { error: "Proposal belum tersimpan. Coba lagi." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const params = await context.params;
    await prisma.proposal.delete({
      where: { id: params.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting proposal:", error);
    return NextResponse.json(
      { error: "Proposal gagal dihapus. Coba lagi." },
      { status: 500 }
    );
  }
}
