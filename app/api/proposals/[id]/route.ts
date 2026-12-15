import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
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
          select: { name: true, company: true }
        }
      }
    });

    if (!proposal) {
      return NextResponse.json(
        { error: "Proposal not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(proposal);
  } catch (error) {
    console.error("Error fetching proposal:", error);
    return NextResponse.json(
      { error: "Failed to fetch proposal" },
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
    const body = await req.json();

    const existing = await prisma.proposal.findUnique({
      where: { id: params.id },
    });
    if (!existing) {
      return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
    }

    const isFinal = existing.status === "ACCEPTED" || existing.status === "REJECTED";
    if (isFinal && body.status && body.status !== existing.status) {
      return NextResponse.json(
        { error: "Keputusan proposal sudah final dan tidak dapat diubah." },
        { status: 409 },
      );
    }

    if (
      (body.status === "ACCEPTED" || body.status === "REJECTED") &&
      existing.status !== body.status
    ) {
      const action = body.status === "ACCEPTED" ? "ACCEPT" : "REJECT";
      await decideProposal(existing.token, action);
      const updated = await prisma.proposal.findUniqueOrThrow({ where: { id: params.id } });
      return NextResponse.json(updated);
    }

    const dataToUpdate: Record<string, unknown> = {};
    if (body.title !== undefined) dataToUpdate.title = body.title;
    if (body.clientId !== undefined) dataToUpdate.clientId = body.clientId;
    if (body.prospectName !== undefined) dataToUpdate.prospectName = body.prospectName;
    if (body.prospectEmail !== undefined) dataToUpdate.prospectEmail = body.prospectEmail;
    if (body.content !== undefined) dataToUpdate.content = body.content;
    if (body.total !== undefined) dataToUpdate.total = body.total;
    if (body.currency !== undefined) dataToUpdate.currency = body.currency;
    if (body.revokedAt !== undefined) {
      dataToUpdate.revokedAt = body.revokedAt ? new Date(body.revokedAt) : null;
    }

    if (Object.keys(dataToUpdate).length > 0) {
      await prisma.proposal.update({
        where: { id: params.id },
        data: dataToUpdate,
      });
    }

    if (body.status === "SENT" && existing.status !== "SENT") {
      const published = await publishProposal(params.id);
      return NextResponse.json(published);
    }

    if (body.status !== undefined && body.status !== existing.status) {
      const updated = await prisma.proposal.update({
        where: { id: params.id },
        data: { status: body.status },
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
      { error: "Failed to update proposal" },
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
      { error: "Failed to delete proposal" },
      { status: 500 }
    );
  }
}
