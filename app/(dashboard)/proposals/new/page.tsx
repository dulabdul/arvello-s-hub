import type { Metadata } from "next";
import { ProposalForm } from "@/components/modules/ProposalForm";

export const metadata: Metadata = { title: "Proposal baru" };

export default async function NewProposalPage({ searchParams }: { searchParams: Promise<{ clientId?: string }> }) {
  return <ProposalForm clientId={(await searchParams).clientId} />;
}
