import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { createInvoice } from "@/lib/services/invoice/payment";
import { computeEnrichedBalance } from "@/lib/services/invoice/balanceQuery";
import { invoiceResponse, paymentFailure } from "@/lib/services/invoice/response";

const itemSchema = z.object({
  id: z.string(),
  description: z.string().min(1, "Deskripsi item wajib diisi"),
  quantity: z.number().positive(),
  rate: z.number().nonnegative(),
});

const invoiceSchema = z.object({
  clientId: z.string().min(1, "Klien wajib dipilih"),
  projectId: z.string().min(1, "Proyek wajib dipilih"),
  dueDate: z.string().date("Periksa tanggal jatuh tempo.").pipe(z.coerce.date()),
  currency: z.enum(["IDR", "USD"]).default("IDR"),
  tax: z.number().nonnegative().default(0),
  discount: z.number().nonnegative().default(0),
  items: z.array(itemSchema).min(1, "Minimal 1 item invoice"),
  status: z.enum(["DRAFT", "SENT", "UNPAID", "PAID", "OVERDUE"]).default("UNPAID"),
});

export async function GET(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const now = new Date();
    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        projectId: string;
        clientId: string;
        number: string;
        items: unknown;
        subtotal: number;
        tax: number;
        discount: number;
        total: number;
        currency: string;
        status: string;
        dueDate: Date;
        paidAt: Date | null;
        sentAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
        clientName: string;
        clientCompany: string | null;
        clientEmail: string | null;
        projectName: string;
        rawPaidAmount: number;
      }>
    >`
      WITH inv_paid AS (
        SELECT
          "invoiceId",
          UPPER("currency") AS curr,
          COALESCE(SUM("amount"), 0)::double precision AS paid
        FROM "Transaction"
        WHERE "invoiceId" IS NOT NULL AND "voidedAt" IS NULL AND "type" = 'INCOME'
        GROUP BY "invoiceId", UPPER("currency")
      )
      SELECT
        i."id", i."projectId", i."clientId", i."number", i."items",
        i."subtotal", i."tax", i."discount", i."total", i."currency",
        i."status", i."dueDate", i."paidAt", i."sentAt", i."createdAt", i."updatedAt",
        c."name" AS "clientName",
        c."company" AS "clientCompany",
        c."email" AS "clientEmail",
        p."name" AS "projectName",
        COALESCE(ip.paid, 0)::double precision AS "rawPaidAmount"
      FROM "Invoice" i
      JOIN "Client" c ON c."id" = i."clientId"
      JOIN "Project" p ON p."id" = i."projectId"
      LEFT JOIN inv_paid ip ON ip."invoiceId" = i."id" AND ip.curr = UPPER(i."currency")
      ORDER BY i."createdAt" DESC
    `;

    return NextResponse.json(
      rows.map((r) => {
        const { rawPaidAmount, clientName, clientCompany, clientEmail, projectName, ...inv } = r;
        const bal = computeEnrichedBalance(
          inv,
          rawPaidAmount > 0 ? [{ amount: Number(rawPaidAmount), currency: inv.currency }] : [],
          now,
        );
        return {
          ...inv,
          clientName,
          clientCompany,
          clientEmail,
          projectName,
          dueDate: new Date(inv.dueDate).toISOString().split("T")[0],
          paidAt: inv.paidAt ? new Date(inv.paidAt).toISOString().split("T")[0] : null,
          paidAmount: bal.paidAmount,
          remainingAmount: bal.remainingAmount,
          paymentState: bal.paymentState,
          overdue: bal.overdue,
        };
      }),
    );
  } catch (error) {
    return paymentFailure(error);
  }
}

export async function POST(request: Request) {
  const denied = await requireSession(request);
  if (denied) return denied;
  try {
    const invoice = await createInvoice(invoiceSchema.parse(await request.json()));
    return NextResponse.json(invoiceResponse(invoice), { status: 201 });
  } catch (error) {
    return paymentFailure(error);
  }
}
