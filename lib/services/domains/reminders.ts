import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { DEFAULT_REGISTRARS, RegistrarItem } from "@/lib/constants/registrars";
import { generateDomainExpiryDigestHtml } from "@/lib/email/domainExpiryTemplate";
import { formatWibDate, getWibParts } from "@/lib/services/finance/reportExport";

export type ExpiryBucket = "critical" | "urgent" | "warning" | "upcoming";

export type DomainExpiryClassification = {
  threshold: 3 | 7 | 14 | 30;
  bucket: ExpiryBucket;
  diffDays: number;
};

export interface DomainAlertItem {
  id: string;
  name: string;
  registrar?: string | null;
  registrarColor?: string | null;
  expiresAt: string;
  diffDays: number;
  threshold: 3 | 7 | 14 | 30;
}

function wibDayNumber(date: Date): number {
  const { year, month, day } = getWibParts(date);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function classifyDomainExpiryWib(
  expiresAt: Date | null | undefined,
  now = new Date(),
): DomainExpiryClassification | null {
  if (!expiresAt) return null;
  const diffDays = wibDayNumber(expiresAt) - wibDayNumber(now);
  if (diffDays < 0 || diffDays > 30) return null;
  if (diffDays <= 3) return { threshold: 3, bucket: "critical", diffDays };
  if (diffDays <= 7) return { threshold: 7, bucket: "urgent", diffDays };
  if (diffDays <= 14) return { threshold: 14, bucket: "warning", diffDays };
  return { threshold: 30, bucket: "upcoming", diffDays };
}

export function sortAndPaginateDomains<T extends { name: string; expiresAt?: Date | string | null }>(
  domains: T[],
  options: {
    sortBy?: "expiresAt" | "name";
    sortDir?: "asc" | "desc";
    page?: number;
    pageSize?: number;
  },
) {
  const sortBy = options.sortBy ?? "expiresAt";
  const sortDir = options.sortDir ?? "asc";
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.max(1, options.pageSize ?? 20);
  const dir = sortDir === "desc" ? -1 : 1;

  const sorted = [...domains].sort((a, b) => {
    if (sortBy === "name") {
      return a.name.localeCompare(b.name) * dir;
    }
    const ta = a.expiresAt ? new Date(a.expiresAt).getTime() : null;
    const tb = b.expiresAt ? new Date(b.expiresAt).getTime() : null;
    if (ta === null && tb === null) return a.name.localeCompare(b.name);
    if (ta === null) return 1;
    if (tb === null) return -1;
    if (ta !== tb) return (ta - tb) * dir;
    return a.name.localeCompare(b.name);
  });

  const start = (page - 1) * pageSize;
  return {
    items: sorted.slice(start, start + pageSize),
    total: sorted.length,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(sorted.length / pageSize)),
  };
}

export async function runDomainReminderDigest(
  now = new Date(),
  options?: {
    recipientEmail?: string | null;
    appUrl?: string;
    domainIdsFilter?: string[];
  },
) {
  const recipient = (
    options?.recipientEmail !== undefined
      ? options.recipientEmail
      : process.env.NOTIFICATION_EMAIL || process.env.ADMIN_EMAIL || ""
  )?.trim();

  if (!recipient) {
    return {
      ok: true,
      queued: false,
      alertCount: 0,
      reason: "NO_RECIPIENT" as const,
      summary: { critical: 0, urgent: 0, warning: 0, upcoming: 0 },
    };
  }

  const setting = await prisma.setting.findUnique({ where: { key: "DOMAIN_REGISTRARS" } });
  const registrars: RegistrarItem[] = setting ? JSON.parse(setting.value) : DEFAULT_REGISTRARS;
  const getRegistrarColor = (name?: string | null) => {
    if (!name) return "#64748B";
    return registrars.find((r) => r.name.toLowerCase() === name.toLowerCase())?.color || "#64748B";
  };

  const domains = await prisma.domain.findMany({
    where: {
      expiresAt: { not: null },
      ...(options?.domainIdsFilter ? { id: { in: options.domainIdsFilter } } : {}),
    },
  });

  // Strict log check: if DomainReminderLog table is unavailable, fail loudly instead of risking duplicates.
  const existingLogs = await prisma.domainReminderLog.findMany({
    where: { domainId: { in: domains.map((d) => d.id) } },
    select: { domainId: true, threshold: true, expiresAt: true },
  });

  const existingSet = new Set(
    existingLogs.map((l) => `${l.domainId}:${l.threshold}:${l.expiresAt.toISOString()}`),
  );

  const candidates: Array<{ alert: DomainAlertItem; bucket: ExpiryBucket; expiresAtDate: Date }> = [];
  for (const domain of domains) {
    if (!domain.expiresAt) continue;
    const classified = classifyDomainExpiryWib(domain.expiresAt, now);
    if (!classified) continue;

    const identity = `${domain.id}:${classified.threshold}:${domain.expiresAt.toISOString()}`;
    if (existingSet.has(identity)) continue;

    candidates.push({
      bucket: classified.bucket,
      expiresAtDate: domain.expiresAt,
      alert: {
        id: domain.id,
        name: domain.name,
        registrar: domain.registrar,
        registrarColor: getRegistrarColor(domain.registrar),
        expiresAt: domain.expiresAt.toISOString(),
        diffDays: classified.diffDays,
        threshold: classified.threshold,
      },
    });
  }

  if (candidates.length === 0) {
    return {
      ok: true,
      queued: false,
      alertCount: 0,
      summary: { critical: 0, urgent: 0, warning: 0, upcoming: 0 },
    };
  }

  const wibDate = formatWibDate(now);
  const appUrl = options?.appUrl || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  // Atomically reserve digest members and enqueue a single consolidated EmailDelivery.
  const txResult = await prisma.$transaction(async (tx) => {
    const grouped: Record<ExpiryBucket, DomainAlertItem[]> = {
      critical: [],
      urgent: [],
      warning: [],
      upcoming: [],
    };
    const reservedKeys: string[] = [];

    for (const c of candidates) {
      const inserted = await tx.$queryRaw<{ id: string }[]>`
        INSERT INTO "DomainReminderLog" (id, "domainId", threshold, "expiresAt", "sentAt")
        VALUES (${crypto.randomUUID()}, ${c.alert.id}, ${c.alert.threshold}, ${c.expiresAtDate}, ${now})
        ON CONFLICT ("domainId", threshold, "expiresAt") DO NOTHING
        RETURNING id
      `;
      if (inserted.length > 0) {
        grouped[c.bucket].push(c.alert);
        reservedKeys.push(`${c.alert.id}:${c.alert.threshold}:${c.alert.expiresAt}`);
      }
    }

    if (reservedKeys.length === 0) {
      return { queued: false, alertCount: 0, grouped };
    }

    reservedKeys.sort();
    const digestHash = crypto
      .createHash("sha256")
      .update(reservedKeys.join("|"))
      .digest("hex")
      .slice(0, 16);
    const deliveryKey = `domain-digest:${wibDate}:${digestHash}`;

    const allReserved = [
      ...grouped.critical,
      ...grouped.urgent,
      ...grouped.warning,
      ...grouped.upcoming,
    ];
    const minDays = Math.min(...allReserved.map((a) => a.diffDays));
    const html = generateDomainExpiryDigestHtml(grouped, appUrl);

    await tx.emailDelivery.createMany({
      data: [
        {
          key: deliveryKey,
          kind: "DOMAIN_DIGEST",
          sourceId: wibDate,
          status: "PENDING",
          nextAttemptAt: new Date(0),
          payload: {
            to: recipient,
            subject: `[DomainOps Alert] ${allReserved.length} Domain Mendekati Jatuh Tempo (H-${minDays})`,
            html,
            memberCount: allReserved.length,
          } as Prisma.InputJsonValue,
        },
      ],
      skipDuplicates: true,
    });

    return { queued: true, alertCount: allReserved.length, grouped };
  });

  return {
    ok: true,
    queued: txResult.queued,
    alertCount: txResult.alertCount,
    summary: {
      critical: txResult.grouped.critical.length,
      urgent: txResult.grouped.urgent.length,
      warning: txResult.grouped.warning.length,
      upcoming: txResult.grouped.upcoming.length,
    },
  };
}
