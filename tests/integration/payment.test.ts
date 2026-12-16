import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../../lib/db/prisma";
import { POST as createInvoiceRoute } from "../../app/api/invoices/route";
import { PUT as updateInvoiceRoute, DELETE as deleteInvoiceRoute } from "../../app/api/invoices/[id]/route";
import { GET as listPaymentsRoute, POST as recordPaymentRoute } from "../../app/api/invoices/[id]/payments/route";
import { POST as voidPaymentRoute } from "../../app/api/invoices/[id]/payments/[paymentId]/void/route";
import { DELETE as deleteTransactionRoute } from "../../app/api/finance/transactions/[id]/route";
import { DELETE as deleteProjectRoute } from "../../app/api/projects/[id]/route";
import { DELETE as deleteClientRoute } from "../../app/api/clients/[id]/route";
import { createTransaction, updateTransaction } from "../../lib/services/finance/transactions";
import { encrypt } from "../../lib/auth";
import { assertTestDatabase } from "../helpers/database";

async function adminRequest(body?: unknown, method = "POST", url = "http://127.0.0.1/api/test") {
  process.env.ADMIN_EMAIL ||= "admin@example.test";
  process.env.ADMIN_PASSWORD ||= "test-password-123456";
  process.env.NEXTAUTH_SECRET ||= "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const token = await encrypt({ user: { email: process.env.ADMIN_EMAIL } });
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      cookie: `fh_session=${token}`,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test("DP03 & DP04: atomic DP/settlement receipts, idempotency, concurrency, voiding, and history protection", async () => {
  assertTestDatabase();
  const tag = randomUUID().slice(0, 8);
  const client = await prisma.client.create({
    data: { name: `DP Client ${tag}`, email: `dp-${tag}@example.test` },
  });
  const project = await prisma.project.create({
    data: { clientId: client.id, name: `DP Project ${tag}`, value: 2_000_000, currency: "IDR" },
  });

  const createdInvoiceIds: string[] = [];
  const manualTxIds: string[] = [];

  try {
    // Helper to create invoice via route
    const createInv = async (status: "DRAFT" | "UNPAID" | "PAID", dueDate = "2027-01-31") => {
      const res = await createInvoiceRoute(
        await adminRequest({
          clientId: client.id,
          projectId: project.id,
          status,
          currency: "IDR",
          dueDate,
          tax: 0,
          discount: 0,
          items: [{ id: "1", description: "Paket Web", quantity: 1, rate: 2_000_000 }],
        }),
      );
      assert.equal(res.status, 201);
      const data = await res.json();
      createdInvoiceIds.push(data.id);
      return data.id as string;
    };

    const draftId = await createInv("DRAFT");
    const invId = await createInv("UNPAID");
    const otherInvId = await createInv("UNPAID");

    // 1. Unauthenticated requests rejected with 401
    assert.equal(
      (await listPaymentsRoute(new Request("http://127.0.0.1"), { params: Promise.resolve({ id: invId }) })).status,
      401,
    );
    assert.equal(
      (
        await recordPaymentRoute(
          new Request("http://127.0.0.1", { method: "POST", body: "{}" }),
          { params: Promise.resolve({ id: invId }) },
        )
      ).status,
      401,
    );

    // 2. Validation errors -> 400 (non-UUID paymentKey, extra field, fractional IDR, future date)
    const payPost = async (targetId: string, payload: unknown) =>
      recordPaymentRoute(await adminRequest(payload), { params: Promise.resolve({ id: targetId }) });

    assert.equal(
      (await payPost(invId, { amountMinor: 500_000, receivedOn: "2026-12-16", paymentKey: "not-uuid" })).status,
      400,
    );
    assert.equal(
      (
        await payPost(invId, {
          amountMinor: 500_000,
          receivedOn: "2026-12-16",
          paymentKey: randomUUID(),
          remainingMinor: 0,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await payPost(invId, {
          amountMinor: 500.5,
          receivedOn: "2026-12-16",
          paymentKey: randomUUID(),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await payPost(invId, {
          amountMinor: 500_000,
          receivedOn: "2099-01-01",
          paymentKey: randomUUID(),
        })
      ).status,
      400,
    );

    // 3. Missing invoice -> 404; DRAFT invoice -> 409; legacy PUT PAID -> 409
    assert.equal(
      (
        await payPost(randomUUID(), {
          amountMinor: 500_000,
          receivedOn: "2026-12-16",
          paymentKey: randomUUID(),
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await payPost(draftId, {
          amountMinor: 500_000,
          receivedOn: "2026-12-16",
          paymentKey: randomUUID(),
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await updateInvoiceRoute(
          await adminRequest({ status: "PAID" }, "PUT"),
          { params: Promise.resolve({ id: invId }) },
        )
      ).status,
      409,
    );

    // 4. Record DP Rp500,000 on 2026-12-16 WIB
    const dpKey = randomUUID();
    const dpRes = await payPost(invId, {
      amountMinor: 500_000,
      receivedOn: "2026-12-16",
      paymentKey: dpKey,
      note: "DP 25%",
    });
    assert.equal(dpRes.status, 201);
    const dpBody = await dpRes.json();
    assert.equal(dpBody.replayed, false);
    assert.deepEqual(dpBody.balance, {
      totalMinor: 2_000_000,
      paidMinor: 500_000,
      remainingMinor: 1_500_000,
      paymentState: "PARTIAL",
    });
    assert.equal(dpBody.paidAt, null);

    // 5. Idempotent replay with same paymentKey returns 200 without adding a second row
    const replayRes = await payPost(invId, {
      amountMinor: 500_000,
      receivedOn: "2026-12-16",
      paymentKey: dpKey,
      note: "DP 25%",
    });
    assert.equal(replayRes.status, 200);
    const replayBody = await replayRes.json();
    assert.equal(replayBody.replayed, true);
    assert.equal(replayBody.paymentId, dpBody.paymentId);
    assert.equal(await prisma.transaction.count({ where: { invoiceId: invId, voidedAt: null } }), 1);

    // 6. Same paymentKey with different amount or different invoice -> 409
    assert.equal(
      (
        await payPost(invId, {
          amountMinor: 600_000,
          receivedOn: "2026-12-16",
          paymentKey: dpKey,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await payPost(otherInvId, {
          amountMinor: 500_000,
          receivedOn: "2026-12-16",
          paymentKey: dpKey,
        })
      ).status,
      409,
    );

    // 7. Concurrent settlement attempts with different keys -> one 201, one 409
    const [settleA, settleB] = await Promise.all([
      payPost(invId, {
        amountMinor: 1_500_000,
        receivedOn: "2026-12-16",
        paymentKey: randomUUID(),
        note: "Pelunasan A",
      }),
      payPost(invId, {
        amountMinor: 1_500_000,
        receivedOn: "2026-12-16",
        paymentKey: randomUUID(),
        note: "Pelunasan B",
      }),
    ]);
    const statuses = [settleA.status, settleB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);
    const winnerBody = settleA.status === 201 ? await settleA.json() : await settleB.json();
    assert.equal(winnerBody.balance.paymentState, "PAID");
    assert.equal(winnerBody.balance.remainingMinor, 0);
    assert.ok(winnerBody.paidAt);

    // 8. History GET returns 2 active payments labeled DP and Pelunasan
    const histRes = await listPaymentsRoute(
      await adminRequest(undefined, "GET"),
      { params: Promise.resolve({ id: invId }) },
    );
    assert.equal(histRes.status, 200);
    const histBody = await histRes.json();
    assert.equal(histBody.payments.length, 2);
    assert.equal(histBody.payments[0].label, "DP");
    assert.equal(histBody.payments[1].label, "Pelunasan");

    // 9. Finance direct edit/delete on invoice-linked transaction rejected with 409; manual tx still works
    assert.equal(
      (
        await deleteTransactionRoute(
          await adminRequest(undefined, "DELETE"),
          { params: Promise.resolve({ id: dpBody.paymentId }) },
        )
      ).status,
      409,
    );
    await assert.rejects(updateTransaction(dpBody.paymentId, { amount: 1 }));

    const manual = await createTransaction({
      type: "EXPENSE",
      amount: 50_000,
      category: "Hosting",
      description: "Manual expense",
      currency: "IDR",
    });
    manualTxIds.push(manual.id);
    await updateTransaction(manual.id, { amount: 60_000 });
    assert.equal(
      (
        await deleteTransactionRoute(
          await adminRequest(undefined, "DELETE"),
          { params: Promise.resolve({ id: manual.id }) },
        )
      ).status,
      200,
    );

    // 10. Deleting invoice/project/client with payment history rejected with 409
    assert.equal(
      (
        await deleteInvoiceRoute(
          await adminRequest(undefined, "DELETE"),
          { params: Promise.resolve({ id: invId }) },
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await deleteProjectRoute(
          await adminRequest(undefined, "DELETE"),
          { params: Promise.resolve({ id: project.id }) },
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await deleteClientRoute(
          await adminRequest(undefined, "DELETE"),
          { params: Promise.resolve({ id: client.id }) },
        )
      ).status,
      409,
    );

    // 11. Voiding the Rp1,500,000 settlement reopens invoice to UNPAID/PARTIAL with Rp500,000 paid
    const voidCall = async (targetInvId: string, targetPayId: string, reason: string) =>
      voidPaymentRoute(
        await adminRequest({ reason }),
        { params: Promise.resolve({ id: targetInvId, paymentId: targetPayId }) },
      );

    // Wrong invoiceId -> 404; empty reason -> 400
    assert.equal((await voidCall(otherInvId, winnerBody.paymentId, "Salah invoice")).status, 404);
    assert.equal((await voidCall(invId, winnerBody.paymentId, "   ")).status, 400);

    const voidRes = await voidCall(invId, winnerBody.paymentId, "Salah nominal transfer");
    assert.equal(voidRes.status, 200);
    const voidBody = await voidRes.json();
    assert.deepEqual(voidBody.balance, {
      totalMinor: 2_000_000,
      paidMinor: 500_000,
      remainingMinor: 1_500_000,
      paymentState: "PARTIAL",
    });
    assert.equal(voidBody.paidAt, null);

    // Voiding twice is idempotent and preserves first voidReason
    const voidReplay = await voidCall(invId, winnerBody.paymentId, "Alasan berbeda");
    assert.equal(voidReplay.status, 200);
    const voidedRow = await prisma.transaction.findUniqueOrThrow({ where: { id: winnerBody.paymentId } });
    assert.equal(voidedRow.voidReason, "Salah nominal transfer");

    // 12. Direct creation as PAID uses internal receipt recording (1 INCOME row with paymentKey)
    const directPaidId = await createInv("PAID");
    const directReceipts = await prisma.transaction.findMany({ where: { invoiceId: directPaidId, voidedAt: null } });
    assert.equal(directReceipts.length, 1);
    assert.ok(directReceipts[0].paymentKey);

    // 13. Invoice without any payment history CAN still be deleted
    assert.equal(
      (
        await deleteInvoiceRoute(
          await adminRequest(undefined, "DELETE"),
          { params: Promise.resolve({ id: draftId }) },
        )
      ).status,
      200,
    );
  } finally {
    await prisma.transaction.deleteMany({ where: { id: { in: manualTxIds } } });
    await prisma.transaction.deleteMany({ where: { invoiceId: { in: createdInvoiceIds } } });
    await prisma.invoice.deleteMany({ where: { id: { in: createdInvoiceIds } } });
    await prisma.project.deleteMany({ where: { id: project.id } });
    await prisma.client.deleteMany({ where: { id: client.id } });
  }
});
