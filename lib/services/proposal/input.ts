import { z } from "zod";
import { itemsTotal, proposalItemSchema, proposalSectionSchema } from "./content";

const optionalText = z.string().trim().max(200).nullish().transform((value) => value || null);

const fields = {
  title: z.string().trim().min(1, "Judul proposal wajib diisi.").max(200),
  clientId: optionalText,
  prospectName: optionalText,
  prospectEmail: z
    .union([z.string().trim().email("Periksa alamat email calon klien."), z.literal("")])
    .nullish()
    .transform((value) => value || null),
  content: z.array(proposalSectionSchema).max(30),
  items: z.array(proposalItemSchema).max(100),
  total: z.number().nonnegative(),
  currency: z.enum(["IDR", "USD"]),
};

export const createProposalSchema = z.object({
  ...fields,
  content: fields.content.default([]),
  items: fields.items.default([]),
  total: fields.total.default(0),
  currency: fields.currency.default("IDR"),
  status: z.enum(["DRAFT", "SENT"]).default("DRAFT"),
});

export const updateProposalSchema = z
  .object({
    ...fields,
    status: z.enum(["DRAFT", "SENT", "VIEWED", "ACCEPTED", "REJECTED"]),
    revokedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .partial();

/** Line items are the source of truth for the price whenever there are any. */
export function withItemTotal<T extends { items?: { quantity: number; rate: number }[]; total?: number }>(data: T): T {
  return data.items?.length ? { ...data, total: itemsTotal(data.items) } : data;
}
