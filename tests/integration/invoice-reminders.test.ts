import assert from "node:assert/strict";
import test from "node:test";
import { GET as openWhatsapp } from "../../app/(dashboard)/invoices/[id]/whatsapp/route";
import { POST as reminders } from "../../app/api/cron/reminders/route";
import { encrypt, sessionCookie } from "../../lib/auth";
import { prisma } from "../../lib/db/prisma";
import { recordPayment } from "../../lib/services/invoice/payment";
import { isReminderDay, runInvoiceReminders } from "../../lib/services/invoice/reminders";
import type { OpsEvent } from "../../lib/services/notify/ops";
import { assertTestDatabase, removeClients } from "../helpers/database";

test("invoice reminders reach the owner on the right days, with the right amount", async () => {
  assertTestDatabase();
  assert.deepEqual([5, 4, 3, 2, 1, 0, -1, -3, -6, -7, -8, -14, -21].filter(isReminderDay), [3, 0, -3, -7, -14, -21]);

  const tag = crypto.randomUUID().slice(0, 8);
  const now = new Date("2026-12-16T01:00:00.000Z");
  const client = await prisma.client.create({ data: { name: `Sari ${tag}`, company: "Toko Sari", phone: "0812-3456-7890" } });
  const project = await prisma.project.create({ data: { clientId: client.id, name: `Website ${tag}` } });
  const create = (name: string, days: number, status: "UNPAID" | "PAID" | "DRAFT" = "UNPAID") => prisma.invoice.create({
    data: {
      clientId: client.id, projectId: project.id, number: `${name}-${tag}`, status, currency: "IDR",
      items: [{ description: "Kerja", quantity: 1, rate: 1_000_000, amount: 1_000_000 }], subtotal: 1_000_000, total: 1_000_000,
      dueDate: new Date(now.getTime() + days * 86_400_000), paidAt: status === "PAID" ? now : null,
    },
  });
  try {
    const soon = await create("SOON", 3);
    const late = await create("LATE", -7);
    const quiet = await create("QUIET", -1);
    await create("PAID", 0, "PAID");
    await create("DRAFT", 0, "DRAFT");
    await recordPayment(soon.id, { amountMinor: 400_000, receivedOn: "2026-12-15", paymentKey: crypto.randomUUID(), note: "DP" }, now);

    // Telegram being down must not stop an invoice from being marked late.
    await assert.rejects(runInvoiceReminders(now, { notify: async () => { throw new Error("down"); } }));
    const statusOf = async (id: string) => (await prisma.invoice.findUniqueOrThrow({ where: { id } })).status;
    assert.equal(await statusOf(late.id), "OVERDUE");
    assert.equal(await statusOf(quiet.id), "OVERDUE");
    assert.equal(await statusOf(soon.id), "UNPAID");

    const runs: OpsEvent[][] = [];
    const notify = async (events: OpsEvent[]) => {
      runs.push(events.filter((event) => event.title.includes(tag)));
      return { configured: true, accepted: events.length, duplicates: 0, rejected: 0 };
    };
    await runInvoiceReminders(now, { notify });
    await runInvoiceReminders(new Date(now.getTime() + 3_600_000), { notify });
    assert.deepEqual(runs[0].map((event) => event.title), [
      `🚨 Invoice LATE-${tag} lewat 7 hari`,
      `⏰ Invoice SOON-${tag} jatuh tempo 3 hari lagi`,
    ]);
    assert.deepEqual(runs[0].map(({ id }) => id), runs[1].map(({ id }) => id));
    assert.ok(runs[0].every(({ id }) => /^[A-Za-z0-9:._-]{1,80}$/.test(id)));
    const fields = Object.fromEntries(runs[0][1].fields);
    assert.equal(fields.Klien, `Sari ${tag} (Toko Sari)`);
    assert.match(fields["Sisa tagihan"], /600\.000.*dari.*1\.000\.000/);
    assert.equal(fields["Jatuh tempo"], "19 Desember 2026");

    // The link in the message opens the client's chat, and only for a signed-in owner.
    process.env.NEXTAUTH_SECRET ??= "s".repeat(32);
    const open = async (id: string, cookie?: string) => openWhatsapp(
      new Request(`https://example.test/invoices/${id}/whatsapp`, { headers: cookie ? { cookie } : {} }),
      { params: Promise.resolve({ id }) },
    );
    assert.equal((await open(soon.id)).status, 401);
    const cookie = `${sessionCookie}=${await encrypt({ user: { email: process.env.ADMIN_EMAIL! } })}`;
    const location = (await open(soon.id, cookie)).headers.get("location")!;
    assert.match(location, /^https:\/\/wa\.me\/6281234567890\?text=/);
    assert.match(decodeURIComponent(location), /600\.000/);
    assert.equal((await open("missing", cookie)).headers.get("location"), "/invoices");
  } finally {
    await removeClients([client.id]);
  }
});

test("the reminder job reports a failing step and still runs the others", async () => {
  assertTestDatabase();
  const previous = { ...process.env };
  const realFetch = globalThis.fetch;
  const domain = await prisma.domain.create({ data: { name: `${crypto.randomUUID()}.example.test`, expiresAt: new Date(Date.now() + 86_400_000) } });
  Object.assign(process.env, { CRON_SECRET: "cron", OPS_NOTIFY_URL: "https://ops.example.test", OPS_NOTIFY_APIKEY: "a", OPS_NOTIFY_TOKEN: "t" });
  const run = () => reminders(new Request("https://example.test/api/cron/reminders", { method: "POST", headers: { authorization: "Bearer cron" } }));
  try {
    globalThis.fetch = async () => new Response("down", { status: 503 });
    const failed = await run();
    assert.equal(failed.status, 500);
    const body = await failed.json();
    assert.deepEqual(body.domains, { failed: true });
    assert.ok(!body.recurring.failed);

    globalThis.fetch = async () => Response.json({ ok: true, accepted: 1, duplicates: 0, rejected: 0 });
    const retried = await run();
    assert.equal(retried.status, 200);
    assert.equal((await retried.json()).domains.notified, true);
  } finally {
    globalThis.fetch = realFetch;
    process.env = previous;
    await prisma.domain.delete({ where: { id: domain.id } });
  }
});
