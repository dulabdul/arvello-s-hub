import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import { EmailProvider } from "../../lib/services/email/delivery";
import {
  queueInvoiceEmail,
  scheduleInvoiceReminders,
  processInvoiceMailDeliveries,
} from "../../lib/services/invoice/mail";
import { assertTestDatabase } from "../helpers/database";

test("invoice email sending and reminders handle validation, double-click, provider failure, paid guard, dueDate change, and cron repeat", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID();
  // Fixed WIB 2026-12-16 08:00:00 WIB === 2026-12-16T01:00:00.000Z
  const nowWib = new Date("2026-12-16T01:00:00.000Z");

  const clientNoEmail = await prisma.client.create({
    data: { name: `No Email ${tag}` },
  });
  const client = await prisma.client.create({
    data: { name: `Mail Client ${tag}`, email: `mail-${tag}@example.test` },
  });
  const project = await prisma.project.create({
    data: { clientId: client.id, name: `Mail Project ${tag}` },
  });

  const createdInvoiceIds: string[] = [];
  try {
    // 1. Empty recipient email rejected with 400
    const invNoEmail = await prisma.invoice.create({
      data: {
        clientId: clientNoEmail.id,
        projectId: project.id,
        number: `INV-NOEMAIL-${tag.slice(0, 6)}`,
        items: [{ description: "Item", quantity: 1, rate: 100000, amount: 100000 }],
        subtotal: 100000,
        total: 100000,
        currency: "IDR",
        status: "DRAFT",
        dueDate: new Date("2026-12-19T01:00:00.000Z"),
      },
    });
    createdInvoiceIds.push(invNoEmail.id);
    await assert.rejects(queueInvoiceEmail(invNoEmail.id), { status: 400 });

    // 2. Double-click enqueues only one delivery for same revision
    const invDraft = await prisma.invoice.create({
      data: {
        clientId: client.id,
        projectId: project.id,
        number: `INV-DRAFT-${tag.slice(0, 6)}`,
        items: [{ description: "Design", quantity: 1, rate: 250000, amount: 250000 }],
        subtotal: 250000,
        total: 250000,
        currency: "IDR",
        status: "DRAFT",
        dueDate: new Date("2026-12-19T01:00:00.000Z"),
      },
    });
    createdInvoiceIds.push(invDraft.id);

    const q1 = await queueInvoiceEmail(invDraft.id);
    const q2 = await queueInvoiceEmail(invDraft.id);
    assert.equal(q1.key, q2.key);
    assert.equal(await prisma.emailDelivery.count({ where: { sourceId: invDraft.id } }), 1);

    // 3. Provider failure keeps invoice DRAFT and sentAt null
    const failProvider: EmailProvider = {
      async send() {
        return { outcome: "retry", code: "HTTP_503" };
      },
    };
    await processInvoiceMailDeliveries(nowWib, { provider: failProvider });
    let freshDraft = await prisma.invoice.findUniqueOrThrow({ where: { id: invDraft.id } });
    assert.equal(freshDraft.status, "DRAFT");
    assert.equal(freshDraft.sentAt, null);

    // 4. Provider success marks DRAFT -> SENT and sets sentAt
    const okProvider: EmailProvider = {
      async send() {
        return { outcome: "sent", providerId: "prov-inv-1" };
      },
    };
    await processInvoiceMailDeliveries(new Date(nowWib.getTime() + 60_000), { provider: okProvider });
    freshDraft = await prisma.invoice.findUniqueOrThrow({ where: { id: invDraft.id } });
    assert.equal(freshDraft.status, "SENT");
    assert.ok(freshDraft.sentAt !== null);

    // 5. Sending a PAID invoice never overwrites status PAID
    const invPaid = await prisma.invoice.create({
      data: {
        clientId: client.id,
        projectId: project.id,
        number: `INV-PAID-${tag.slice(0, 6)}`,
        items: [{ description: "Paid work", quantity: 1, rate: 500000, amount: 500000 }],
        subtotal: 500000,
        total: 500000,
        currency: "IDR",
        status: "PAID",
        paidAt: nowWib,
        dueDate: new Date("2026-12-10T01:00:00.000Z"), // past due, must stay PAID!
      },
    });
    createdInvoiceIds.push(invPaid.id);
    await queueInvoiceEmail(invPaid.id);
    await processInvoiceMailDeliveries(nowWib, { provider: okProvider });
    assert.equal((await prisma.invoice.findUniqueOrThrow({ where: { id: invPaid.id } })).status, "PAID");

    // 6. Reminders H-3, H0, H+3 + overdue transition + repeat cron idempotency
    const invH3 = await prisma.invoice.create({
      data: {
        clientId: client.id,
        projectId: project.id,
        number: `INV-H3-${tag.slice(0, 6)}`,
        items: [{ description: "H3", quantity: 1, rate: 100000, amount: 100000 }],
        subtotal: 100000,
        total: 100000,
        currency: "IDR",
        status: "UNPAID",
        dueDate: new Date("2026-12-19T01:00:00.000Z"), // +3 days WIB
      },
    });
    const invH0 = await prisma.invoice.create({
      data: {
        clientId: client.id,
        projectId: project.id,
        number: `INV-H0-${tag.slice(0, 6)}`,
        items: [{ description: "H0", quantity: 1, rate: 100000, amount: 100000 }],
        subtotal: 100000,
        total: 100000,
        currency: "IDR",
        status: "SENT",
        dueDate: new Date("2026-12-16T01:00:00.000Z"), // 0 days WIB
      },
    });
    const invPlus3 = await prisma.invoice.create({
      data: {
        clientId: client.id,
        projectId: project.id,
        number: `INV-P3-${tag.slice(0, 6)}`,
        items: [{ description: "P3", quantity: 1, rate: 100000, amount: 100000 }],
        subtotal: 100000,
        total: 100000,
        currency: "IDR",
        status: "UNPAID",
        dueDate: new Date("2026-12-13T01:00:00.000Z"), // -3 days WIB -> overdue + H+3
      },
    });
    createdInvoiceIds.push(invH3.id, invH0.id, invPlus3.id);

    await scheduleInvoiceReminders(nowWib);
    await scheduleInvoiceReminders(nowWib); // repeat cron must not duplicate

    assert.equal((await prisma.invoice.findUniqueOrThrow({ where: { id: invPlus3.id } })).status, "OVERDUE");
    assert.equal((await prisma.invoice.findUniqueOrThrow({ where: { id: invPaid.id } })).status, "PAID");

    assert.equal(await prisma.emailDelivery.count({ where: { sourceId: invH3.id, kind: "INVOICE_REMINDER" } }), 1);
    assert.equal(await prisma.emailDelivery.count({ where: { sourceId: invH0.id, kind: "INVOICE_REMINDER" } }), 1);
    assert.equal(await prisma.emailDelivery.count({ where: { sourceId: invPlus3.id, kind: "INVOICE_REMINDER" } }), 1);

    // 7. Invoice paid right before worker runs -> reminder skipped!
    await prisma.invoice.update({ where: { id: invH3.id }, data: { status: "PAID", paidAt: nowWib } });

    // 8. Invoice dueDate changed right before worker runs -> stale reminder skipped!
    await prisma.invoice.update({
      where: { id: invH0.id },
      data: { dueDate: new Date("2026-12-25T01:00:00.000Z") },
    });

    const deliveredIds: string[] = [];
    const trackingProvider: EmailProvider = {
      async send(msg) {
        deliveredIds.push(msg.sourceId);
        return { outcome: "sent", providerId: `prov-${msg.sourceId}` };
      },
    };
    await processInvoiceMailDeliveries(nowWib, { provider: trackingProvider });
    assert.ok(!deliveredIds.includes(invH3.id));
    assert.ok(!deliveredIds.includes(invH0.id));
    assert.ok(deliveredIds.includes(invPlus3.id));
  } finally {
    await prisma.emailDelivery.deleteMany({ where: { sourceId: { in: createdInvoiceIds } } });
    await prisma.client.deleteMany({ where: { id: { in: [client.id, clientNoEmail.id] } } });
  }
});
