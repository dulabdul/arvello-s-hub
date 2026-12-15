import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../lib/db/prisma";
import {
  CloudflareError,
  createDnsRecord,
  createZone,
  deleteDnsRecord,
  getDnsRecords,
  syncZonesFromCloudflare,
} from "../../lib/services/cloudflare/api";
import { applyWhoisLookupToDomain, lookupWhois } from "../../lib/services/whois";
import { assertTestDatabase } from "../helpers/database";

const fakeAuth = { token: "test-cf-token", accountId: "acc-123" };

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

test("Cloudflare API handles new/existing zones, PENDING->ACTIVE sync, 401/429/timeout, A/CNAME/TXT/MX DNS, and WHOIS failure preservation", async () => {
  assertTestDatabase();
  const tag = crypto.randomUUID().slice(0, 8);
  const newDomain = `new-${tag}.example.test`;
  const existingDomain = `exist-${tag}.example.test`;

  try {
    // 1. Token rejected (401) fails immediately without retry
    let authCalls = 0;
    const rejectFetch: typeof fetch = async () => {
      authCalls++;
      return jsonResponse({ success: false, errors: [{ code: 10000, message: "Authentication error" }] }, 401);
    };
    await assert.rejects(
      getDnsRecords("zone-1", { auth: fakeAuth, fetchFn: rejectFetch }),
      (err: unknown) => err instanceof CloudflareError && err.status === 401,
    );
    assert.equal(authCalls, 1);

    // 2. Safe GET retries on 429 and succeeds
    let rateCalls = 0;
    const rateFetch: typeof fetch = async () => {
      rateCalls++;
      if (rateCalls === 1) {
        return jsonResponse({ success: false, errors: [{ message: "Rate limited" }] }, 429, { "Retry-After": "0" });
      }
      return jsonResponse({ success: true, result: [{ id: "rec-1", type: "A", name: newDomain, content: "1.2.3.4" }] });
    };
    const records = await getDnsRecords("zone-1", { auth: fakeAuth, fetchFn: rateFetch, maxRetries: 2 });
    assert.equal(rateCalls, 2);
    assert.equal(records.length, 1);

    // 3. createZone recovers existing zone on ambiguous timeout without creating duplicate
    let createZoneCalls = 0;
    const ambiguousZoneFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if (init?.method === "POST" && url.endsWith("/zones")) {
        createZoneCalls++;
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }
      if (url.includes(`/zones?name=${encodeURIComponent(existingDomain)}`)) {
        return jsonResponse({
          success: true,
          result: [{ id: "zone-exist", name: existingDomain, status: "active" }],
        });
      }
      return jsonResponse({ success: true, result: [] });
    };
    const recoveredZone = await createZone(existingDomain, { auth: fakeAuth, fetchFn: ambiguousZoneFetch });
    assert.equal(createZoneCalls, 1);
    assert.equal(recoveredZone.id, "zone-exist");

    // 4. DNS records A, CNAME, TXT, MX (including priority) and ambiguous write reconciliation
    const createdRecords: Array<{ id: string; type: string; name: string; content: string; priority?: number }> = [];
    let mxTimedOutOnce = false;
    const dnsFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method === "POST" && url.endsWith("/dns_records")) {
        const body = JSON.parse(String(init?.body));
        const rec = { id: `rec-${createdRecords.length + 1}`, ...body };
        createdRecords.push(rec);
        if (body.type === "MX" && !mxTimedOutOnce) {
          mxTimedOutOnce = true;
          throw new DOMException("Timeout after server accepted", "TimeoutError");
        }
        return jsonResponse({ success: true, result: rec });
      }
      if (method === "GET" && url.endsWith("/dns_records")) {
        return jsonResponse({ success: true, result: createdRecords });
      }
      if (method === "DELETE") {
        return jsonResponse({ success: true, result: { id: "rec-1" } });
      }
      return jsonResponse({ success: false, errors: [{ message: "Unexpected" }] }, 500);
    };

    const aRec = await createDnsRecord("zone-1", { type: "A", name: newDomain, content: "1.1.1.1" }, { auth: fakeAuth, fetchFn: dnsFetch });
    const cnameRec = await createDnsRecord("zone-1", { type: "CNAME", name: `www.${newDomain}`, content: newDomain }, { auth: fakeAuth, fetchFn: dnsFetch });
    const txtRec = await createDnsRecord("zone-1", { type: "TXT", name: newDomain, content: "v=spf1 ~all" }, { auth: fakeAuth, fetchFn: dnsFetch });
    const mxRec = await createDnsRecord("zone-1", { type: "MX", name: newDomain, content: "mail.example.test", priority: 10 }, { auth: fakeAuth, fetchFn: dnsFetch });
    assert.equal(aRec.type, "A");
    assert.equal(cnameRec.type, "CNAME");
    assert.equal(txtRec.type, "TXT");
    assert.equal(mxRec.type, "MX");
    assert.equal(mxRec.priority, 10);
    assert.equal(createdRecords.length, 4); // MX was reconciled from GET, not duplicated!
    await deleteDnsRecord("zone-1", aRec.id, { auth: fakeAuth, fetchFn: dnsFetch });

    // 5. Sync zones: creates new zone and transitions existing PENDING -> ACTIVE without wiping registrar/expiresAt
    const existingExp = new Date("2027-06-01T00:00:00.000Z");
    const seeded = await prisma.domain.create({
      data: {
        name: existingDomain,
        zoneId: "zone-exist",
        status: "PENDING",
        registrar: "Namecheap",
        expiresAt: existingExp,
      },
    });

    const syncFetch: typeof fetch = async () =>
      jsonResponse({
        success: true,
        result: [
          { id: "zone-exist", name: existingDomain, status: "active" },
          { id: "zone-new", name: newDomain, status: "pending" },
        ],
        result_info: { total_pages: 1 },
      });

    const syncResult = await syncZonesFromCloudflare({ auth: fakeAuth, fetchFn: syncFetch });
    assert.equal(syncResult.syncedCount, 1);

    const updatedExist = await prisma.domain.findUniqueOrThrow({ where: { id: seeded.id } });
    assert.equal(updatedExist.status, "ACTIVE");
    assert.equal(updatedExist.registrar, "Namecheap");
    assert.equal(updatedExist.expiresAt?.toISOString(), existingExp.toISOString());

    const createdNew = await prisma.domain.findUniqueOrThrow({ where: { name: newDomain } });
    assert.equal(createdNew.status, "PENDING");

    // 6. WHOIS lookup failure must NOT overwrite valid registrar or expiresAt; invalid hostname rejected
    const badWhois = await lookupWhois("bad;rm -rf /");
    assert.equal(badWhois.success, false);

    const afterFailedWhois = await applyWhoisLookupToDomain(seeded.id, async () => {
      throw new Error("WHOIS timeout");
    });
    assert.equal(afterFailedWhois.domain.registrar, "Namecheap");
    assert.equal(afterFailedWhois.domain.expiresAt?.toISOString(), existingExp.toISOString());
  } finally {
    await prisma.domain.deleteMany({
      where: { name: { in: [newDomain, existingDomain] } },
    });
  }
});
