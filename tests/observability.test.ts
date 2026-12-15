import test from "node:test";
import assert from "node:assert/strict";
import { createLogEvent, redactString, redactValue } from "../lib/observability";

test("observability redacts cookies, tokenized URLs, secrets, emails, phones, amounts, and exception messages", () => {
  const raw =
    "Bearer super-secret-token Cookie: fh_session=abc.def.ghi https://app.test/proposal/550e8400-e29b-41d4-a716-446655440000 contact user@example.com +6281234567890 Rp 1.500.000";
  const cleaned = redactString(raw);
  assert.ok(!cleaned.includes("super-secret-token"));
  assert.ok(!cleaned.includes("abc.def.ghi"));
  assert.ok(!cleaned.includes("550e8400-e29b-41d4-a716-446655440000"));
  assert.ok(!cleaned.includes("user@example.com"));
  assert.ok(!cleaned.includes("081234567890"));
  assert.ok(!cleaned.includes("1.500.000"));

  const redactedObj = redactValue({
    authorization: "Bearer xyz",
    cookie: "fh_session=123",
    email: "client@corp.id",
    total: 250000,
    html: "<p>Secret doc</p>",
    safeKey: "ok",
  }) as Record<string, unknown>;

  assert.equal(redactedObj.authorization, "[REDACTED]");
  assert.equal(redactedObj.cookie, "[REDACTED]");
  assert.equal(redactedObj.email, "[REDACTED]");
  assert.equal(redactedObj.total, "[REDACTED]");
  assert.equal(redactedObj.html, "[REDACTED]");
  assert.equal(redactedObj.safeKey, "ok");

  const err = new Error("Failed for user@example.com with Bearer tok_999");
  const event = createLogEvent({
    requestId: "req-1",
    operation: "invoice.send",
    statusCode: 500,
    durationMs: 42,
    error: err,
  });

  assert.equal(event.requestId, "req-1");
  assert.equal(event.operation, "invoice.send");
  assert.equal(event.statusCode, 500);
  assert.equal(event.durationMs, 42);
  assert.ok(!JSON.stringify(event).includes("user@example.com"));
  assert.ok(!JSON.stringify(event).includes("tok_999"));
});
