import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { newLineItem } from "@/components/modules/lineItem";
import { ProposalForm } from "@/components/modules/ProposalForm";
import { prisma } from "@/lib/db/prisma";
import { readItems, readSections } from "@/lib/services/proposal/content";

export const metadata: Metadata = { title: "Ubah proposal" };

export default async function EditProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const proposal = await prisma.proposal.findUnique({ where: { id } });
  if (!proposal || proposal.status === "ACCEPTED" || proposal.status === "REJECTED") notFound();

  // Proposals from before line items were stored only have a total, so it becomes the first row.
  const stored = readItems(proposal.items);
  const items = stored.length ? stored : [{ description: proposal.title, quantity: 1, rate: proposal.total }];

  return (
    <ProposalForm
      initial={{
        id: proposal.id,
        title: proposal.title,
        clientId: proposal.clientId ?? "",
        prospectName: proposal.prospectName ?? "",
        prospectEmail: proposal.prospectEmail ?? "",
        currency: proposal.currency === "USD" ? "USD" : "IDR",
        sections: readSections(proposal.content).map((section, index) => ({ id: `${index}`, ...section })),
        items: items.map((item, index) => newLineItem({ id: `${index}`, ...item })),
      }}
    />
  );
}
