import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import {
  deliverPending,
  enqueue,
  EmailProvider,
} from "../../lib/services/email/delivery";
import { assertTestDatabase } from "../helpers/database";

test("email delivery queue handles success, 429, 5xx, permanent failure, uncertain timeout, crash lease, concurrency, and pause", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID();
  const key = (name: string) => `test:${tag}:${name}`;
  const t0 = new Date("2026-12-16T01:00:00.000Z");

  try {
    // 1. Success + idempotent enqueue
    await enqueue(key("ok"), "src-1", { kind: "INVOICE", payload: { to: "a@example.test", subject: "Hi" } });
    await enqueue(key("ok"), "src-1", { kind: "INVOICE", payload: { to: "changed@example.test" } }); // ignored duplicate

    const seenKeys: string[] = [];
    const okProvider: EmailProvider = {
      async send(msg) {
        seenKeys.push(msg.idempotencyKey);
        return { outcome: "sent", providerId: "prov-1" };
      },
    };
    const r1 = await deliverPending(t0, { provider: okProvider });
    assert.equal(r1.sent, 1);
    assert.deepEqual(seenKeys, [key("ok")]);
    const okRow = await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("ok") } });
    assert.equal(okRow.status, "SENT");
    assert.equal(okRow.providerId, "prov-1");
    assert.equal((okRow.payload as { to: string }).to, "a@example.test");

    // 2. 429 with Retry-After (120s > 60s default backoff)
    await enqueue(key("rate"), "src-2", { kind: "INVOICE", payload: { to: "b@example.test" } });
    const rateKeys: string[] = [];
    const rateProvider: EmailProvider = {
      async send(msg) {
        rateKeys.push(msg.idempotencyKey);
        if (rateKeys.length === 1) {
          return { outcome: "retry", code: "HTTP_429", retryAfterSeconds: 120 };
        }
        return { outcome: "sent", providerId: "prov-2" };
      },
    };
    await deliverPending(t0, { provider: rateProvider });
    const rateRow = await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("rate") } });
    assert.equal(rateRow.status, "PENDING");
    assert.equal(rateRow.nextAttemptAt.getTime(), t0.getTime() + 120_000);
    // Not due yet at +60s
    assert.equal((await deliverPending(new Date(t0.getTime() + 60_000), { provider: rateProvider })).sent, 0);
    // Due at +120s with exact same idempotency key
    assert.equal((await deliverPending(new Date(t0.getTime() + 120_000), { provider: rateProvider })).sent, 1);
    assert.deepEqual(rateKeys, [key("rate"), key("rate")]);

    // 3. 5xx backoff schedule: 1m, 5m, 30m, then FAILED
    await enqueue(key("5xx"), "src-3", { kind: "INVOICE", payload: { to: "c@example.test" } });
    const fail5xx: EmailProvider = {
      async send() {
        return { outcome: "retry", code: "HTTP_503" };
      },
    };
    await deliverPending(t0, { provider: fail5xx });
    let row5xx = await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("5xx") } });
    assert.equal(row5xx.nextAttemptAt.getTime(), t0.getTime() + 60_000);

    const t1 = new Date(t0.getTime() + 60_000);
    await deliverPending(t1, { provider: fail5xx });
    row5xx = await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("5xx") } });
    assert.equal(row5xx.nextAttemptAt.getTime(), t1.getTime() + 5 * 60_000);

    const t2 = new Date(t1.getTime() + 5 * 60_000);
    await deliverPending(t2, { provider: fail5xx });
    row5xx = await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("5xx") } });
    assert.equal(row5xx.nextAttemptAt.getTime(), t2.getTime() + 30 * 60_000);

    const t3 = new Date(t2.getTime() + 30 * 60_000);
    const final5xx = await deliverPending(t3, { provider: fail5xx });
    assert.equal(final5xx.failed, 1);
    row5xx = await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("5xx") } });
    assert.equal(row5xx.status, "FAILED");

    // 4. Permanent rejection
    await enqueue(key("perm"), "src-4", { kind: "INVOICE", payload: { to: "bad@example.test" } });
    const permProvider: EmailProvider = {
      async send() {
        return { outcome: "permanent_failure", code: "INVALID_RECIPIENT" };
      },
    };
    const rPerm = await deliverPending(t0, { provider: permProvider });
    assert.equal(rPerm.failed, 1);
    assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("perm") } })).status, "FAILED");

    // 5. Timeout after provider accepted -> UNCERTAIN, held from auto-retry
    await enqueue(key("timeout"), "src-5", { kind: "INVOICE", payload: { to: "t@example.test" } });
    let timeoutCalls = 0;
    const timeoutProvider: EmailProvider = {
      async send() {
        timeoutCalls++;
        return { outcome: "uncertain", code: "NETWORK_TIMEOUT" };
      },
    };
    const rTimeout = await deliverPending(t0, { provider: timeoutProvider });
    assert.equal(rTimeout.uncertain, 1);
    assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("timeout") } })).status, "UNCERTAIN");
    await deliverPending(new Date(t0.getTime() + 3600_000), { provider: timeoutProvider });
    assert.equal(timeoutCalls, 1); // never auto-retried!

    // 6. Expired lease (crashed worker) -> UNCERTAIN, not auto-retried
    await prisma.emailDelivery.create({
      data: {
        key: key("crashed"),
        kind: "INVOICE",
        sourceId: "src-6",
        payload: { to: "crash@example.test" },
        status: "CLAIMED",
        attempts: 1,
        leaseUntil: new Date(t0.getTime() - 1000),
      },
    });
    let crashCalls = 0;
    const rCrash = await deliverPending(t0, {
      provider: {
        async send() {
          crashCalls++;
          return { outcome: "sent", providerId: "never" };
        },
      },
    });
    assert.equal(rCrash.uncertain, 1);
    assert.equal(crashCalls, 0);
    assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("crashed") } })).status, "UNCERTAIN");

    // 7. Concurrent workers deliver each message at most once
    await enqueue(key("concurrent"), "src-7", { kind: "INVOICE", payload: { to: "c7@example.test" } });
    let concurrentCalls = 0;
    const slowProvider: EmailProvider = {
      async send() {
        concurrentCalls++;
        await new Promise((r) => setTimeout(r, 40));
        return { outcome: "sent", providerId: "prov-7" };
      },
    };
    const [w1, w2] = await Promise.all([
      deliverPending(t0, { provider: slowProvider }),
      deliverPending(t0, { provider: slowProvider }),
    ]);
    assert.equal(w1.sent + w2.sent, 1);
    assert.equal(concurrentCalls, 1);

    // 8. Pause switch holds queue without deleting
    await enqueue(key("paused"), "src-8", { kind: "INVOICE", payload: { to: "p@example.test" } });
    const rPaused = await deliverPending(t0, { paused: true, provider: okProvider });
    assert.equal(rPaused.sent, 0);
    assert.equal((await prisma.emailDelivery.findUniqueOrThrow({ where: { key: key("paused") } })).status, "PENDING");
    const rResumed = await deliverPending(t0, { paused: false, provider: okProvider });
    assert.equal(rResumed.sent, 1);
  } finally {
    await prisma.emailDelivery.deleteMany({
      where: { key: { startsWith: `test:${tag}:` } },
    });
  }
});
