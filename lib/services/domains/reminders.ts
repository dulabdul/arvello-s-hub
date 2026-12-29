import { createHash } from "node:crypto";
import { formatDate, relativeDay } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import { getWibParts } from "@/lib/services/finance/reportExport";
import { MAX_FIELDS, notifyOps, type Notify } from "@/lib/services/notify/ops";

export type DomainExpiryClassification = {
  threshold: 3 | 7 | 14 | 30;
  diffDays: number;
};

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
  if (diffDays <= 3) return { threshold: 3, diffDays };
  if (diffDays <= 7) return { threshold: 7, diffDays };
  if (diffDays <= 14) return { threshold: 14, diffDays };
  return { threshold: 30, diffDays };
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

/** One message for every domain that reached a new threshold. A domain is marked only after the message is accepted. */
export async function runDomainReminders(
  now = new Date(),
  { notify = notifyOps, domainIdsFilter }: { notify?: Notify; domainIdsFilter?: string[] } = {},
) {
  const domains = await prisma.domain.findMany({
    where: { expiresAt: { not: null }, ...(domainIdsFilter && { id: { in: domainIdsFilter } }) },
    include: { reminderLogs: { select: { threshold: true, expiresAt: true } } },
    orderBy: { expiresAt: "asc" },
  });

  const due = domains.flatMap(({ id, name, registrar, expiresAt, reminderLogs }) => {
    const threshold = classifyDomainExpiryWib(expiresAt, now)?.threshold;
    if (!expiresAt || !threshold) return [];
    const isDone = reminderLogs.some((log) => log.threshold === threshold && log.expiresAt.getTime() === expiresAt.getTime());
    return isDone ? [] : [{ id, name, registrar, expiresAt, threshold }];
  });
  if (due.length === 0) return { alertCount: 0, notified: false };

  const members = due.map(({ id, threshold, expiresAt }) => `${id}:${threshold}:${expiresAt.toISOString()}`).sort();
  const listed = due.length > MAX_FIELDS ? due.slice(0, MAX_FIELDS - 1) : due;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ?? "";
  const { configured, accepted, duplicates } = await notify([{
    id: `domain:${createHash("sha256").update(members.join("|")).digest("hex").slice(0, 32)}`,
    kind: "domain_expiry",
    title: due.length === 1 ? `🌐 Domain ${due[0].name} segera habis` : `🌐 ${due.length} domain segera habis`,
    fields: [
      ...listed.map(({ name, registrar, expiresAt }): [string, string] => [
        name,
        `${relativeDay(expiresAt, now)}, ${formatDate(expiresAt)}${registrar ? `, ${registrar}` : ""}`,
      ]),
      ...(listed.length < due.length ? [["Lainnya", `${due.length - listed.length} domain lagi`] as [string, string]] : []),
    ],
    url: `${appUrl}/domains`,
  }]);
  if (!configured) return { alertCount: due.length, notified: false };
  if (accepted + duplicates === 0) throw new Error("OPS Monitor menolak isi pesan domain");

  await prisma.domainReminderLog.createMany({
    data: due.map(({ id, threshold, expiresAt }) => ({ domainId: id, threshold, expiresAt, sentAt: now })),
    skipDuplicates: true,
  });
  return { alertCount: due.length, notified: true };
}
