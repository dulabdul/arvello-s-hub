import { requireSession } from "@/lib/auth";
import { paymentFailure } from "@/lib/services/invoice/response";
import { NextResponse } from "next/server";
import { createTransaction } from "@/lib/services/finance/transactions";
import { z } from "zod";

const transactionSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  amount: z.number().positive(),
  category: z.string().min(1, "Kategori wajib diisi"),
  description: z.string().optional(),
  date: z.string().pipe(z.coerce.date()),
  currency: z.enum(["IDR", "USD"]).optional(),
  invoiceId: z.never().optional(),
});

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const validated = transactionSchema.parse(body);

    const transaction = await createTransaction({
      type: validated.type,
      amount: validated.amount,
      category: validated.category,
      description: validated.description,
      date: validated.date,
      currency: validated.currency,
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
