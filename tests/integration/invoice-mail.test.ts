import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import { enqueue, type EmailProvider, type EmailSendResult } from "../../lib/services/email/delivery";
import {
  queueInvoiceEmail,
  sendInvoiceEmail,
  processInvoiceMailDeliveries,
} from "../../lib/services/invoice/mail";
import { assertTestDatabase, removeClients } from "../helpers/database";

test("invoice email handles validation, double-click, provider failure, paid guard, and sending again", async () => {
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

    // 6. An invoice already sent is refused, unless asked to send again
    await assert.rejects(sendInvoiceEmail(invDraft.id, { provider: okProvider }), { status: 409 });
    assert.equal((await sendInvoiceEmail(invDraft.id, { provider: okProvider, resend: true })).status, "SENT");

    // 7. Sending now touches only its own message, and pressing again after a refusal retries it
    const create = (number: string) => prisma.invoice.create({
      data: {
        clientId: client.id, projectId: project.id, number: `${number}-${tag.slice(0, 6)}`,
        items: [{ description: "Work", quantity: 1, rate: 100000, amount: 100000 }],
        subtotal: 100000, total: 100000, currency: "IDR", status: "UNPAID", dueDate: nowWib,
      },
    });
    const [waiting, direct] = [await create("INV-WAIT"), await create("INV-NOW")];
    createdInvoiceIds.push(waiting.id, direct.id);
    await queueInvoiceEmail(waiting.id);
    const recipients: unknown[] = [];
    const reply = (result: EmailSendResult): EmailProvider => ({
      async send(message) {
        recipients.push((message.payload as { to: string }).to);
        return result;
      },
    });
    const refused = await sendInvoiceEmail(direct.id, { recipientEmail: "salah@example.test", provider: reply({ outcome: "permanent_failure", code: "HTTP_422" }) });
    assert.equal(refused.status, "FAILED");
    const busy = await sendInvoiceEmail(direct.id, { recipientEmail: "benar@example.test", provider: reply({ outcome: "retry", code: "HTTP_503" }) });
    assert.equal(busy.status, "PENDING");
    const sent = await sendInvoiceEmail(direct.id, { recipientEmail: "benar@example.test", provider: reply({ outcome: "sent", providerId: "p" }) });
    assert.equal(sent.status, "SENT");
    assert.deepEqual(recipients, ["salah@example.test", "benar@example.test", "benar@example.test"]);
    assert.equal((await prisma.emailDelivery.findFirstOrThrow({ where: { sourceId: waiting.id } })).status, "PENDING");

    // 8. A client reminder queued before the move to Telegram is dropped, not sent
    const oldKey = `invoice:reminder:${direct.id}`;
    await enqueue(oldKey, direct.id, { kind: "INVOICE_REMINDER", payload: { to: "klien@example.test" } });
    await processInvoiceMailDeliveries(new Date(), { key: oldKey, provider: reply({ outcome: "sent", providerId: "p" }) });
    assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { key: oldKey } })).status, "CANCELLED");
    assert.equal(recipients.length, 3);
  } finally {
    await prisma.emailDelivery.deleteMany({ where: { sourceId: { in: createdInvoiceIds } } });
    await removeClients([client.id, clientNoEmail.id]);
  }
});
