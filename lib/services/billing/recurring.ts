import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { PaymentError } from "@/lib/services/invoice/payment";

export const recurringSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  title: z.string().trim().min(1, "Isi nama tagihan atau biaya.").max(160),
  amount: z.number().positive("Nominal harus lebih dari 0."),
  currency: z.enum(["IDR", "USD"]),
  intervalMonths: z.number().int().min(1).max(36),
  nextDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pilih tanggal berikutnya."),
  dueInDays: z.number().int().min(0).max(90),
  category: z.string().trim().max(80).optional().nullable(),
  projectId: z.string().min(1).optional().nullable(),
  domainId: z.string().min(1).optional().nullable(),
  active: z.boolean(),
});

export type RecurringInput = z.infer<typeof recurringSchema>;

/** Validates the links and returns the row to store. Client billing always follows the project's currency. */
export async function recurringData(input: RecurringInput) {
  const base = {
    ...input,
    nextDate: new Date(input.nextDate),
    dayOfMonth: Number(input.nextDate.slice(8)),
    category: input.category || null,
  };
  if (input.type === "EXPENSE") return { ...base, projectId: null, domainId: input.domainId || null };

  if (!input.projectId) throw new PaymentError(400, "Pilih proyek yang akan ditagih.");
  const project = await prisma.project.findUnique({ where: { id: input.projectId }, select: { currency: true } });
  if (!project) throw new PaymentError(404, "Proyek tidak ditemukan. Muat ulang halaman.");
  return { ...base, currency: project.currency, projectId: input.projectId, domainId: input.domainId || null };
}
