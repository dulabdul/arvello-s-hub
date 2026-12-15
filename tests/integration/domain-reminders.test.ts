import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import {
  classifyDomainExpiryWib,
  runDomainReminderDigest,
  sortAndPaginateDomains,
} from "../../lib/services/domains/reminders";
import { assertTestDatabase } from "../helpers/database";

test("domain expiry WIB classification covers exact boundary days and null", () => {
  // 2026-12-16 08:00 WIB === 2026-12-16T01:00:00.000Z
  const now = new Date("2026-12-16T01:00:00.000Z");
  const addDays = (d: number) => new Date(now.getTime() + d * 86_400_000);

  assert.equal(classifyDomainExpiryWib(null, now), null);
  assert.equal(classifyDomainExpiryWib(addDays(-1), now), null);
  assert.equal(classifyDomainExpiryWib(addDays(0), now)?.threshold, 3);
  assert.equal(classifyDomainExpiryWib(addDays(3), now)?.threshold, 3);
  assert.equal(classifyDomainExpiryWib(addDays(4), now)?.threshold, 7);
  assert.equal(classifyDomainExpiryWib(addDays(7), now)?.threshold, 7);
  assert.equal(classifyDomainExpiryWib(addDays(8), now)?.threshold, 14);
  assert.equal(classifyDomainExpiryWib(addDays(14), now)?.threshold, 14);
  assert.equal(classifyDomainExpiryWib(addDays(15), now)?.threshold, 30);
  assert.equal(classifyDomainExpiryWib(addDays(30), now)?.threshold, 30);
  assert.equal(classifyDomainExpiryWib(addDays(31), now), null);
});

test("domain sorting sorts entire dataset before pagination", () => {
  const items = [
    { name: "z.test", expiresAt: new Date("2027-03-01T00:00:00Z") },
    { name: "a.test", expiresAt: new Date("2027-01-01T00:00:00Z") },
    { name: "m.test", expiresAt: new Date("2027-02-01T00:00:00Z") },
    { name: "none.test", expiresAt: null },
  ];
  const page1 = sortAndPaginateDomains(items, { sortBy: "expiresAt", sortDir: "asc", page: 1, pageSize: 2 });
  const page2 = sortAndPaginateDomains(items, { sortBy: "expiresAt", sortDir: "asc", page: 2, pageSize: 2 });
  assert.deepEqual(page1.items.map((d) => d.name), ["a.test", "m.test"]);
  assert.deepEqual(page2.items.map((d) => d.name), ["z.test", "none.test"]);
});

test("domain reminder digest reserves members atomically, queues one email, handles concurrent cron, renewal cycle, and zero recipient", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID().slice(0, 8);
  const now = new Date("2026-12-16T01:00:00.000Z"); // 2026-12-16 08:00 WIB
  const d1Name = `crit-${tag}.example.test`;
  const d2Name = `warn-${tag}.example.test`;
  const d1Exp = new Date(now.getTime() + 2 * 86_400_000); // H-2 -> threshold 3
  const d2Exp = new Date(now.getTime() + 10 * 86_400_000); // H-10 -> threshold 14

  try {
    const d1 = await prisma.domain.create({ data: { name: d1Name, expiresAt: d1Exp, registrar: "Cloudflare" } });
    const d2 = await prisma.domain.create({ data: { name: d2Name, expiresAt: d2Exp, registrar: "Namecheap" } });

    // 1. Zero recipient skips cleanly without creating logs or deliveries
    const noRecip = await runDomainReminderDigest(now, { recipientEmail: "" });
    assert.equal(noRecip.queued, false);
    assert.equal(await prisma.domainReminderLog.count({ where: { domainId: { in: [d1.id, d2.id] } } }), 0);

    // 2. Concurrent cron runs reserve members atomically and enqueue only ONE digest for our domains
    const [r1, r2] = await Promise.all([
      runDomainReminderDigest(now, { recipientEmail: "ops@example.test", domainIdsFilter: [d1.id, d2.id] }),
      runDomainReminderDigest(now, { recipientEmail: "ops@example.test", domainIdsFilter: [d1.id, d2.id] }),
    ]);
    assert.equal(r1.alertCount + r2.alertCount, 2);
    assert.equal((r1.queued ? 1 : 0) + (r2.queued ? 1 : 0), 1);

    const logs = await prisma.domainReminderLog.findMany({ where: { domainId: { in: [d1.id, d2.id] } } });
    assert.equal(logs.length, 2);

    // 3. Re-running on same cycle sends nothing
    const repeat = await runDomainReminderDigest(now, { recipientEmail: "ops@example.test", domainIdsFilter: [d1.id, d2.id] });
    assert.equal(repeat.alertCount, 0);
    assert.equal(repeat.queued, false);

    // 4. Renewing d1 to a new expiry date opens a new reminder cycle
    const renewedNow = new Date("2027-12-14T01:00:00.000Z");
    const renewedExp = new Date("2027-12-16T01:00:00.000Z"); // H-2 on renewed cycle
    await prisma.domain.update({ where: { id: d1.id }, data: { expiresAt: renewedExp } });
    const renewedRun = await runDomainReminderDigest(renewedNow, { recipientEmail: "ops@example.test", domainIdsFilter: [d1.id] });
    assert.equal(renewedRun.alertCount, 1);
    assert.equal(renewedRun.queued, true);
  } finally {
    await prisma.emailDelivery.deleteMany({ where: { kind: "DOMAIN_DIGEST", sourceId: { in: ["2026-12-16", "2027-12-14"] } } });
    await prisma.domain.deleteMany({ where: { name: { in: [d1Name, d2Name] } } });
  }
});
