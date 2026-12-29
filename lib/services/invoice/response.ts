import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { PaymentError } from "./payment";
import { BalanceError, PaymentState } from "./balance";
import { EnrichedInvoiceBalance } from "./balanceQuery";

export function invoiceResponse(
  i: Prisma.InvoiceGetPayload<{
    include: {
      client: { select: { name: true; company: true; email: true; phone: true } };
      project: { select: { name: true } };
    };
  }>,
  balance?: EnrichedInvoiceBalance,
) {
  const paymentState: PaymentState =
    balance?.paymentState ?? (i.status === "PAID" ? "PAID" : "UNPAID");
  return {
    ...i,
    clientName: i.client.name,
    clientCompany: i.client.company,
    clientEmail: i.client.email,
    clientPhone: i.client.phone,
    projectName: i.project.name,
    dueDate: i.dueDate.toISOString().split("T")[0],
    paidAt: i.paidAt?.toISOString().split("T")[0] ?? null,
    paidAmount: balance?.paidAmount ?? (i.status === "PAID" ? i.total : 0),
    remainingAmount: balance?.remainingAmount ?? (i.status === "PAID" ? 0 : i.total),
    paymentState,
    overdue: balance?.overdue ?? false,
  };
}

export function paymentFailure(error: unknown) {
  const fail = (status: number, message: string) => NextResponse.json({ error: message }, { status });
  if (error instanceof PaymentError) return fail(error.status, error.message);
  if (error instanceof BalanceError) return fail(error.status, error.message);
  if (error instanceof ZodError) return fail(400, error.issues[0].message);
  if (error instanceof SyntaxError) return fail(400, "Periksa format data.");
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") return fail(404, "Data tidak ditemukan. Muat ulang halaman.");
    if (["P2002", "P2003", "P2034"].includes(error.code)) {
      return fail(409, "Data berubah. Muat ulang halaman sebelum mencoba lagi.");
    }
  }
  return fail(500, "Gagal mengakses data. Muat ulang halaman lalu coba lagi.");
}
