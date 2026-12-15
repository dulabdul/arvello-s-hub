import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { ProposalError, publishProposal } from "@/lib/services/proposal/decision";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const proposals = await prisma.proposal.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        client: {
          select: { name: true, company: true }
        }
      }
    });

    return NextResponse.json(proposals);
  } catch (error) {
    console.error("Error fetching proposals:", error);
    return NextResponse.json(
      { error: "Failed to fetch proposals" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    
    const shouldPublish = body.status === "SENT";
    const created = await prisma.proposal.create({
      data: {
        title: body.title,
        clientId: body.clientId || null,
        prospectName: body.prospectName || null,
        prospectEmail: body.prospectEmail || null,
        content: body.content,
        total: body.total || 0,
        currency: body.currency || "IDR",
        status: "DRAFT",
      },
    });

    const proposal = shouldPublish ? await publishProposal(created.id) : created;
    return NextResponse.json(proposal, { status: 201 });
  } catch (error) {
    if (error instanceof ProposalError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error creating proposal:", error);
    return NextResponse.json(
      { error: "Failed to create proposal" },
      { status: 500 }
    );
  }
}
