import assert from "node:assert/strict";
import test from "node:test";
import { loginTarget } from "../lib/client/loginTarget";

test("login returns to the page that was asked for, and never to another site", () => {
  const origin = "https://hub.example.test";
  const target = (next: string) => loginTarget(`?next=${encodeURIComponent(next)}`, origin);
  assert.equal(loginTarget("", origin), `${origin}/`);
  assert.equal(target("/invoices/1/whatsapp"), `${origin}/invoices/1/whatsapp`);
  for (const next of ["https://evil.test", "//evil.test", "/\\evil.test", "/\t/evil.test", "javascript:alert(1)", "http://["]) {
    assert.equal(target(next), `${origin}/`, next);
  }
});
