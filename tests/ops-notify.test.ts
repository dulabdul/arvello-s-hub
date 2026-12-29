import assert from "node:assert/strict";
import test from "node:test";
import { notifyOps, type OpsEvent } from "../lib/services/notify/ops";

const TOKEN = "opm_synthetic_token_for_tests";
const event = (id: string, extra: Partial<OpsEvent> = {}): OpsEvent => ({ id, kind: "test", title: "Judul", fields: [], ...extra });

function withEnv(run: () => Promise<void>, url = "https://ops.example.test/rest/v1/rpc/ops_notify") {
  return async () => {
    Object.assign(process.env, { OPS_NOTIFY_URL: url, OPS_NOTIFY_APIKEY: "anon", OPS_NOTIFY_TOKEN: TOKEN });
    try {
      await run();
    } finally {
      for (const key of ["OPS_NOTIFY_URL", "OPS_NOTIFY_APIKEY", "OPS_NOTIFY_TOKEN"]) delete process.env[key];
    }
  };
}

function recorder(reply: (events: OpsEvent[]) => Response) {
  const calls: { headers: Headers; body: { p_token: string; p_events: OpsEvent[] } }[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ headers: new Headers(init.headers), body });
    return reply(body.p_events);
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const accept = (events: OpsEvent[]) => Response.json({ ok: true, accepted: events.length, duplicates: 0, rejected: 0 });

test("sends at most 20 events per call and adds up the answers", withEnv(async () => {
  const { calls, fetchImpl } = recorder(accept);
  const result = await notifyOps(Array.from({ length: 25 }, (_, i) => event(`e${i}`)), { fetchImpl });
  assert.deepEqual(calls.map((call) => call.body.p_events.length), [20, 5]);
  assert.equal(calls[0].body.p_token, TOKEN);
  assert.equal(calls[0].headers.get("apikey"), "anon");
  assert.deepEqual(result, { configured: true, accepted: 25, duplicates: 0, rejected: 0 });
}));

test("long names, line breaks and unusable links never make a message invalid", withEnv(async () => {
  const { calls, fetchImpl } = recorder(accept);
  await notifyOps([event("a", {
    title: "x".repeat(400),
    fields: Array.from({ length: 12 }, () => ["L".repeat(80), `baris satu\nbaris dua ${"y".repeat(400)}`]),
    url: "http://localhost:3000/invoices",
  })], { fetchImpl });
  const [sent] = calls[0].body.p_events;
  assert.equal(sent.title.length, 200);
  assert.equal(sent.fields.length, 8);
  assert.ok(sent.fields.every(([label, value]) => label.length === 40 && value.length === 300 && !value.includes("\n")));
  assert.equal(sent.url, "");
  await notifyOps([event("b", { title: "🌐".repeat(300) })], { fetchImpl });
  assert.ok(calls[1].body.p_events[0].title.isWellFormed());
}));

test("does nothing until it is set up, or when there is nothing to say", async () => {
  const { calls, fetchImpl } = recorder(accept);
  assert.equal((await notifyOps([event("a")], { fetchImpl })).configured, false);
  await withEnv(async () => {
    assert.equal((await notifyOps([], { fetchImpl })).configured, true);
  })();
  assert.equal(calls.length, 0);
});

test("a refusal is an error, without the token in it", withEnv(async () => {
  for (const reply of [() => new Response("down", { status: 500 }), () => Response.json({ ok: false, error: "invalid_token" })]) {
    await assert.rejects(notifyOps([event("a")], { fetchImpl: recorder(reply).fetchImpl }), (error: Error) => {
      assert.ok(!error.message.includes(TOKEN));
      return /OPS Monitor/.test(error.message);
    });
  }
}));
