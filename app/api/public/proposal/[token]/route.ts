import { NextResponse } from "next/server";
import {
  decideProposal,
  proposalActionSchema,
  ProposalError,
  viewProposal,
} from "@/lib/services/proposal/decision";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const proposal = await viewProposal(token);
    return NextResponse.json(proposal);
  } catch (error) {
    if (error instanceof ProposalError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error fetching public proposal:", error);
    return NextResponse.json(
      { error: "Proposal gagal dimuat. Coba lagi." },
      { status: 500 },
    );
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await params;
    const body = await req.json().catch(() => null);
    const parsed = proposalActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Pilihan tidak dikenali." }, { status: 400 });
    }

    const status = await decideProposal(token, parsed.data.action);
    return NextResponse.json({ status });
  } catch (error) {
    if (error instanceof ProposalError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error updating proposal status:", error);
    return NextResponse.json(
      { error: "Keputusan belum tersimpan. Coba lagi." },
      { status: 500 },
    );
  }
}
