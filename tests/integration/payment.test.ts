import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { POST } from "@/app/api/invoices/route";
import { PUT, DELETE } from "@/app/api/invoices/[id]/route";
import { DELETE as deleteEntry } from "@/app/api/finance/transactions/[id]/route";
import { updateTransaction } from "@/lib/services/finance/transactions";

const context = (id: string) => ({ params: Promise.resolve({ id }) });
import { encrypt } from "@/lib/auth";
import { assertTestDatabase } from "../helpers/database";
let cookie: string;
const request = (body: object) => new Request("http://localhost/api/invoices", {
  method: "POST", headers: { cookie }, body: JSON.stringify(body),
});

test("invoice payments commit with their ledger entry", async (t) => {
  assertTestDatabase();
  cookie = "fh_session=" + await encrypt({ user: { email: process.env.ADMIN_EMAIL! } });
  const client = await prisma.client.create({ data: { name: "Test payment", email: "payment@example.test" } });
  t.after(async () => {
    await prisma.client.delete({ where: { id: client.id } });
  });
  const project = await prisma.project.create({ data: { name: "Test payment", clientId: client.id } });
  const data = {
    clientId: client.id, projectId: project.id, dueDate: "2026-12-20",
    items: [{ id: "1", description: "Test", quantity: 2, rate: 62500, amount: 1 }],
  };
  const create = async (status: string, currency = "IDR") => {
    const response = await POST(request({ ...data, status, currency }));
    assert.equal(response.status, 201);
    return (await response.json()).id as string;
  };
  const id = await create("UNPAID");
  const change = (status: string) => PUT(request({ status }), context(id));
  const remove = () => DELETE(request({}), context(id));
  const read = (invoiceId = id) => prisma.invoice.findUniqueOrThrow({
    where: { id: invoiceId }, include: { transactions: true },
  });
  assert.equal((await change("BAD")).status, 400);
  assert.equal((await DELETE(request({}), context(randomUUID()))).status, 404);

  const results = await Promise.all([change("PAID"), change("PAID")]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  const first = await read();
  assert.ok(first.paidAt);
  assert.equal(first.transactions[0]?.amount, 125000);
  assert.equal(first.transactions[0].type, "INCOME");
  assert.equal(first.transactions[0].currency, "IDR");
  assert.equal(await prisma.transaction.count({ where: { invoiceId: id } }), 1);
  assert.equal((await change("PAID")).status, 200);
  assert.deepEqual((await read()).paidAt, first.paidAt);
  assert.equal((await deleteEntry(request({}), context(first.transactions[0].id))).status, 409);
  await assert.rejects(updateTransaction(first.transactions[0].id, { amount: 1 }));
  assert.deepEqual((await read()).transactions[0], first.transactions[0]);

  assert.equal((await change("UNPAID")).status, 200);
  const unpaid = await read();
  assert.equal(unpaid.transactions.length, 0);
  assert.equal(unpaid.paidAt, null);

  const paid = await read(await create("PAID", "USD"));
  assert.equal(paid.transactions[0]?.currency, "USD");
  assert.equal(paid.transactions[0].amount, 125000);
  assert.ok(paid.paidAt);
  assert.equal((paid.items as { amount: number }[])[0].amount, 125000);

  const trigger = "fail_" + randomUUID().replaceAll("-", "");
  const failWrite = async (operation: "INSERT" | "DELETE", table: "Invoice" | "Transaction", run: () => Promise<Response>) => {
    const row = operation === "INSERT" ? "NEW" : "OLD";
    const column = table === "Invoice" ? "id" : "invoiceId";
    assert.match(id, /^[a-f0-9-]+$/);
    await prisma.$executeRawUnsafe(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced payment failure'; END; $$`);
    try {
      await prisma.$executeRawUnsafe(`CREATE TRIGGER ${trigger} BEFORE ${operation} ON "${table}"
        FOR EACH ROW WHEN (${row}."${column}" = '${id}') EXECUTE FUNCTION ${trigger}()`);
      assert.equal((await run()).status, 500);
    } finally {
      await prisma.$executeRawUnsafe(`DROP FUNCTION ${trigger}() CASCADE`);
    }
  };
  await failWrite("INSERT", "Transaction", () => change("PAID"));
  assert.deepEqual(await read(), unpaid);
  assert.equal((await change("PAID")).status, 200);
  const restored = await read();
  assert.equal(restored.transactions[0]?.amount, 125000);
  await failWrite("DELETE", "Transaction", () => change("UNPAID"));
  assert.deepEqual(await read(), restored);
  await failWrite("DELETE", "Invoice", remove);
  assert.deepEqual(await read(), restored);

  const manual = await prisma.transaction.create({ data: { type: "INCOME", amount: 125000, category: "Manual" } });
  t.after(async () => { await prisma.transaction.deleteMany({ where: { id: manual.id } }); });
  assert.equal((await remove()).status, 200);
  assert.equal(await prisma.invoice.count({ where: { id } }), 0);
  assert.equal(await prisma.transaction.count({ where: { invoiceId: id } }), 0);
  assert.deepEqual(await prisma.transaction.findUnique({ where: { id: manual.id } }), manual);
});
