import assert from "node:assert/strict";
import test from "node:test";
import { SignJWT } from "jose";
import { readAuthConfig } from "@/lib/config/server";
import { decrypt } from "@/lib/auth";
import * as crypto from "@/lib/services/crypto";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as cron } from "@/app/api/cron/domain-reminders/route";
import { GET as clients } from "@/app/api/clients/route";
import { prisma } from "@/lib/db/prisma";
import { rateLimit } from "@/lib/services/rateLimit";
import { assertTestDatabase } from "../helpers/database";

const email = "user@example.test";
const password = "test-password";
const secret = "a".repeat(32);
const request = (value: string) => new Request("https://example.test/api/auth/login", {
  method: "POST", body: JSON.stringify({ email, password: value }),
});

test("auth fails closed, issues seven-day sessions and clears the same cookie", async () => {
  Object.assign(process.env, { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, NEXTAUTH_SECRET: secret });
  for (const name of ["ADMIN_EMAIL", "ADMIN_PASSWORD", "NEXTAUTH_SECRET"]) {
    const original = process.env[name]!;
    process.env[name] = "";
    assert.throws(readAuthConfig);
    assert.equal((await login(request(password))).status, 503);
    process.env[name] = original;
  }
  assert.equal((await login(request("wrong"))).status, 401);
  const response = await login(request(password));
  const cookie = response.cookies.get("fh_session")!;
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.sameSite, "lax");
  assert.equal(cookie.path, "/");
  const session = await decrypt(cookie.value);
  assert.equal(session!.exp! - session!.iat!, 7 * 86400);
  const expired = await new SignJWT({ user: { email } }).setProtectedHeader({ alg: "HS256" })
    .setIssuedAt(1).setExpirationTime(2).sign(new TextEncoder().encode(secret));
  assert.equal(await decrypt(expired), null);
  process.env.NEXTAUTH_SECRET = "b".repeat(32);
  assert.equal(await decrypt(cookie.value), null);
  const cleared = (await logout(request(password))).cookies.get("fh_session")!;
  assert.equal(cleared.path, "/");
  assert.equal(cleared.maxAge, 0);
  assert.equal(cleared.value, "");
  assert.equal((await clients(new Request("https://example.test/api/clients"))).status, 401);
});

test("cron requires configured bearer authorization and ignores URL secrets", async () => {
  const url = "https://example.test/api/cron/domain-reminders?secret=test";
  for (const value of ["", "test"]) {
    process.env.CRON_SECRET = value;
    assert.equal((await cron(new Request(url, { method: "POST" }))).status, 401);
  }
});

test("AES-GCM supports existing 32-byte keys and new hex keys", () => {
  process.env.ENCRYPTION_KEY = "";
  assert.throws(() => crypto.encrypt("sample"));
  for (const key of ["a".repeat(32), "b".repeat(64)]) {
    process.env.ENCRYPTION_KEY = key;
    const ciphertext = crypto.encrypt("sample");
    assert.equal(crypto.decrypt(ciphertext), "sample");
    assert.throws(() => crypto.decrypt(ciphertext + "aa"));
  }
});

test("parallel logins share an atomic counter and recover after expiry", async (t) => {
  assertTestDatabase();
  process.env.TRUSTED_IP_HEADER = "x-real-ip";
  const req = new Request("https://example.test", { headers: { "x-real-ip": "192.0.2.17" } });
  const now = Date.now();
  await prisma.rateLimit.deleteMany();
  t.after(async () => {
    await prisma.rateLimit.deleteMany();
    await prisma.$disconnect();
  });
  const results = await Promise.all(Array.from({ length: 7 }, () => rateLimit(req, "login", now)));
  assert.equal(results.filter(r => r?.status === 429).length, 2);
  assert.equal(results.find(Boolean)?.headers.get("Retry-After"), "60");
  assert.equal(await rateLimit(req, "login", now + 60_000), undefined);
});
