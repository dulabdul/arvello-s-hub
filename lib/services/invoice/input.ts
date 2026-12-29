import { z } from "zod";

const itemSchema = z.object({
  id: z.string(),
  description: z.string().trim().min(1, "Isi nama pekerjaan di setiap baris."),
  quantity: z.number().positive("Jumlah harus lebih dari 0."),
  rate: z.number().nonnegative(),
});

const billing = {
  dueDate: z.string().date("Periksa tanggal jatuh tempo.").pipe(z.coerce.date()),
  tax: z.number().nonnegative().default(0),
  discount: z.number().nonnegative().default(0),
  items: z.array(itemSchema).min(1, "Minimal 1 item invoice"),
};

const status = z.enum(["DRAFT", "SENT", "UNPAID", "PAID", "OVERDUE"]);

export const createInvoiceSchema = z.object({
  clientId: z.string().min(1, "Klien wajib dipilih"),
  projectId: z.string().min(1, "Proyek wajib dipilih"),
  currency: z.enum(["IDR", "USD"]).default("IDR"),
  ...billing,
  status: status.default("UNPAID"),
});

export const draftContentSchema = z.object({ ...billing, status: z.enum(["DRAFT", "UNPAID"]) });
export const statusSchema = z.object({ status });

export type DraftContent = z.infer<typeof draftContentSchema>;
