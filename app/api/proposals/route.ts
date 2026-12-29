import { requireSession } from "@/lib/auth";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { createProposalSchema, withItemTotal } from "@/lib/services/proposal/input";
import { ProposalError, publishProposal } from "@/lib/services/proposal/decision";

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const proposals = await prisma.proposal.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        client: {
          select: { name: true, company: true, phone: true }
        }
      }
    });

    return NextResponse.json(proposals);
  } catch (error) {
    console.error("Error fetching proposals:", error);
    return NextResponse.json(
      { error: "Daftar proposal gagal dimuat." },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const denied = await requireSession(req);
  if (denied) return denied;
  const parsed = createProposalSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }
  try {
    const { status, ...data } = withItemTotal(parsed.data);
    const created = await prisma.proposal.create({ data });
    const proposal = status === "SENT" ? await publishProposal(created.id) : created;
    return NextResponse.json(proposal, { status: 201 });
  } catch (error) {
    if (error instanceof ProposalError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error creating proposal:", error);
    return NextResponse.json({ error: "Proposal belum tersimpan. Coba lagi." }, { status: 500 });
  }
}
