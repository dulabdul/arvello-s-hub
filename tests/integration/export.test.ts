import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import { exportEntityData, serializeCsv } from "../../lib/services/export/serialize";
import { GET as exportRoute } from "../../app/api/exports/[entity]/route";
import { assertTestDatabase } from "../helpers/database";

test("data portability export handles clients, projects, invoices, transactions, CSV formula protection, multiline, Unicode, null dates, and unauthenticated denial", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID().slice(0, 8);

  // 1. Unauthenticated request denied with 401
  const denied = await exportRoute(new Request("http://127.0.0.1/api/exports/clients"), {
    params: Promise.resolve({ entity: "clients" }),
  });
  assert.equal(denied.status, 401);

  // 2. Unit test CSV escaping, multiline, commas, Unicode, formula injection, null dates
  const csvSample = serializeCsv(
    ["id", "name", "notes", "date"],
    [
      {
        id: "1",
        name: 'PT "Bintang", Nusantara 🚀',
        notes: "Baris 1\nBaris 2",
        date: null,
      },
      {
        id: "2",
        name: "=CMD|' /C calc'!A0",
        notes: "+1234",
        date: "2026-12-16T00:00:00.000Z",
      },
    ],
  );
  assert.ok(csvSample.includes('"PT ""Bintang"", Nusantara 🚀"'));
  assert.ok(csvSample.includes('"Baris 1\nBaris 2"'));
  assert.ok(csvSample.includes("'=CMD|' /C calc'!A0"));
  assert.ok(csvSample.includes("'+1234"));

  // 3. Seed > 1 page (55 clients) + projects + invoices + transactions
  const clientIds: string[] = [];
  try {
    const bulkClients = Array.from({ length: 55 }, (_, i) => ({
      name: i === 0 ? `=SUM(A1:A2), Multiline\nClient 🚀 ${tag}` : `Export Client ${i} ${tag}`,
      email: `exp-${i}-${tag}@example.test`,
      leadSource: "Organic",
    }));
    await prisma.client.createMany({ data: bulkClients });
    const createdClients = await prisma.client.findMany({
      where: { email: { endsWith: `-${tag}@example.test` } },
      select: { id: true },
    });
    clientIds.push(...createdClients.map((c) => c.id));

    const firstClientId = clientIds[0];
    const project = await prisma.project.create({
      data: {
        clientId: firstClientId,
        name: `Export Project ${tag}`,
        status: "IN_PROGRESS",
        value: 500000,
        currency: "IDR",
        deadline: null,
      },
    });
    const invoice = await prisma.invoice.create({
      data: {
        clientId: firstClientId,
        projectId: project.id,
        number: `INV-EXP-${tag}`,
        items: [{ description: "Item", quantity: 1, rate: 500000, amount: 500000 }],
        subtotal: 500000,
        total: 500000,
        currency: "IDR",
        status: "UNPAID",
        dueDate: new Date("2026-12-30T00:00:00.000Z"),
      },
    });
    const tx = await prisma.transaction.create({
      data: {
        type: "EXPENSE",
        amount: 25000,
        currency: "IDR",
        category: "Hosting",
        description: `Export Tx ${tag}`,
        date: new Date("2026-12-16T00:00:00.000Z"),
      },
    });

    const clientsExport = await exportEntityData("clients", "json");
    const matchingClients = (clientsExport.rows as Array<{ email?: string; password?: string }>).filter(
      (r) => typeof r.email === "string" && r.email.endsWith(`-${tag}@example.test`),
    );
    assert.equal(matchingClients.length, 55);
    assert.ok(!("password" in matchingClients[0]));

    const projectsExport = await exportEntityData("projects", "csv");
    assert.ok(projectsExport.body.includes(`Export Project ${tag}`));
    assert.ok(projectsExport.body.includes(firstClientId));

    const invoicesExport = await exportEntityData("invoices", "json");
    const invRow = (invoicesExport.rows as Array<{ number: string; clientId: string; projectId: string; currency: string }>).find(
      (r) => r.number === invoice.number,
    );
    assert.ok(invRow);
    assert.equal(invRow.clientId, firstClientId);
    assert.equal(invRow.projectId, project.id);
    assert.equal(invRow.currency, "IDR");

    const txExport = await exportEntityData("transactions", "json");
    const txRow = (txExport.rows as Array<{ id: string; currency: string }>).find((r) => r.id === tx.id);
    assert.ok(txRow);
    assert.equal(txRow.currency, "IDR");

    await prisma.transaction.delete({ where: { id: tx.id } });
  } finally {
    await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  }
});
