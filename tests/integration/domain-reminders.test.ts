import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import {
  classifyDomainExpiryWib,
  runDomainReminders,
  sortAndPaginateDomains,
} from "../../lib/services/domains/reminders";
import type { OpsEvent, OpsResult } from "../../lib/services/notify/ops";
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

test("domain reminders post one message per threshold and retry until it is accepted", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID().slice(0, 8);
  const now = new Date("2026-12-16T01:00:00.000Z");
  const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000);
  const answer = (result: Partial<OpsResult> = {}): OpsResult => ({ configured: true, accepted: 1, duplicates: 0, rejected: 0, ...result });
  const sent: OpsEvent[] = [];
  const notify = async (events: OpsEvent[]) => {
    sent.push(...events);
    return answer();
  };
  const ids: string[] = [];
  try {
    for (let i = 0; i < 10; i++) {
      const { id } = await prisma.domain.create({ data: { name: `d${i}-${tag}.example.test`, expiresAt: inDays(i + 1), registrar: "Cloudflare" } });
      ids.push(id);
    }
    const marked = () => prisma.domainReminderLog.count({ where: { domainId: { in: ids } } });

    await assert.rejects(runDomainReminders(now, { domainIdsFilter: ids, notify: async () => { throw new Error("down"); } }));
    await assert.rejects(runDomainReminders(now, { domainIdsFilter: ids, notify: async () => answer({ accepted: 0, rejected: 1 }) }));
    assert.equal((await runDomainReminders(now, { domainIdsFilter: ids, notify: async () => answer({ configured: false }) })).notified, false);
    assert.equal(await marked(), 0);

    assert.deepEqual(await runDomainReminders(now, { domainIdsFilter: ids, notify }), { alertCount: 10, notified: true });
    assert.equal(await marked(), 10);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].title, "🌐 10 domain segera habis");
    assert.equal(sent[0].fields.length, 8);
    assert.deepEqual(sent[0].fields[0], [`d0-${tag}.example.test`, "besok, 17 Des 2026, Cloudflare"]);
    assert.deepEqual(sent[0].fields[7], ["Lainnya", "3 domain lagi"]);
    assert.match(sent[0].id, /^[A-Za-z0-9:._-]{1,80}$/);

    assert.equal((await runDomainReminders(now, { domainIdsFilter: ids, notify })).alertCount, 0);
    assert.equal(sent.length, 1);

    // A renewed domain starts over with its new date.
    await prisma.domain.update({ where: { id: ids[0] }, data: { expiresAt: inDays(367) } });
    assert.equal((await runDomainReminders(inDays(365), { domainIdsFilter: [ids[0]], notify })).alertCount, 1);
  } finally {
    await prisma.domain.deleteMany({ where: { id: { in: ids } } });
  }
});
