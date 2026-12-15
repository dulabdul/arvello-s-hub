import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";

const limits = { login: 5, decision: 10, read: 60 };

function source(request: Request) {
  const header = process.env.TRUSTED_IP_HEADER;
  const ip = header && request.headers.get(header)?.trim();
  if (!ip || !isIP(ip)) return "shared";
  return isIP(ip) === 6 ? new URL(`http://[${ip}]`).hostname : ip;
}

export async function rateLimit(request: Request, action: keyof typeof limits, now = Date.now()) {
  const key = createHash("sha256").update(`${action}:${source(request)}`).digest("hex");
  const start = new Date(now);
  const end = new Date(now + 60_000);
  const [row] = await prisma.$queryRaw<{ count: number; expiresAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt") VALUES (${key}, 1, (${end}::timestamptz AT TIME ZONE 'UTC'))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= (${start}::timestamptz AT TIME ZONE 'UTC') THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= (${start}::timestamptz AT TIME ZONE 'UTC') THEN (${end}::timestamptz AT TIME ZONE 'UTC') ELSE "RateLimit"."expiresAt" END
    RETURNING "count", "expiresAt"
  `;
  if (Math.random() < 0.01) {
    await prisma.rateLimit.deleteMany({ where: { expiresAt: { lte: start } } });
  }
  if (row.count > limits[action]) {
    const retry = Math.max(1, Math.ceil((row.expiresAt.getTime() - now) / 1000));
    return NextResponse.json({ error: "Terlalu banyak permintaan" }, {
      status: 429, headers: { "Retry-After": String(retry), "Cache-Control": "no-store" },
    });
  }
}
