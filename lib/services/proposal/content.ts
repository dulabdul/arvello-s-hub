import { z } from "zod";

export const proposalSectionSchema = z.object({
  title: z.string().trim().min(1, "Judul bagian wajib diisi.").max(120),
  body: z.string().max(20000),
});

export const proposalItemSchema = z.object({
  description: z.string().trim().min(1, "Isi nama pekerjaan.").max(300),
  quantity: z.number().positive("Jumlah harus lebih dari 0."),
  rate: z.number().nonnegative(),
});

export type ProposalItem = z.infer<typeof proposalItemSchema>;
export type ProposalSectionContent = z.infer<typeof proposalSectionSchema>;

const legacySection = z.object({ title: z.string().catch(""), body: z.string().catch("") });

/** Stored JSON may predate the current shape, so unreadable parts are dropped rather than thrown. */
export function readSections(value: unknown): ProposalSectionContent[] {
  return z.array(legacySection).catch([]).parse(value);
}

export function readItems(value: unknown): ProposalItem[] {
  return z.array(proposalItemSchema).catch([]).parse(value);
}

export function itemsTotal(items: Pick<ProposalItem, "quantity" | "rate">[]): number {
  return items.reduce((sum, item) => sum + item.quantity * item.rate, 0);
}
