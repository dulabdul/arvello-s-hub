import type { Metadata } from "next";
import { PublicProposal } from "@/components/modules/PublicProposal";
import { getBusinessProfile } from "@/lib/db/business";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposal", robots: { index: false, follow: false } };

export default async function PublicProposalPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, business] = await Promise.all([params, getBusinessProfile()]);
  // Loaded in the browser so that link previews from chat apps do not mark the proposal as viewed.
  return <PublicProposal token={token} business={business} />;
}
