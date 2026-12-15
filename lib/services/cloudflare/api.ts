import { DomainStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { decrypt } from "@/lib/services/crypto";

const CF_API_BASE = "https://api.cloudflare.com/client/v4";
const DEFAULT_TIMEOUT_MS = 10_000;

export type CloudflareAuth = {
  token: string;
  accountId: string;
};

export type CloudflareOptions = {
  fetchFn?: typeof fetch;
  auth?: CloudflareAuth;
  timeoutMs?: number;
  maxRetries?: number;
};

export type CloudflareZone = {
  id: string;
  name: string;
  status: string;
  name_servers?: string[];
};

export type CloudflareDnsRecord = {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied?: boolean;
  ttl?: number;
  priority?: number;
};

export const dnsRecordInputSchema = z.object({
  type: z.enum(["A", "AAAA", "CNAME", "TXT", "MX", "NS", "SRV"]),
  name: z.string().trim().min(1),
  content: z.string().trim().min(1),
  proxied: z.boolean().optional(),
  ttl: z.number().int().positive().optional(),
  priority: z.number().int().min(0).max(65535).optional(),
});

export type DnsRecordInput = z.infer<typeof dnsRecordInputSchema>;

export class CloudflareError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterSeconds?: number,
    public code?: number,
  ) {
    super(message);
    this.name = "CloudflareError";
  }
}

export async function getCloudflareAuth(options?: CloudflareOptions): Promise<CloudflareAuth> {
  if (options?.auth) return options.auth;
  const tokenSetting = await prisma.setting.findUnique({ where: { key: "CLOUDFLARE_API_TOKEN" } });
  const accountSetting = await prisma.setting.findUnique({ where: { key: "CLOUDFLARE_ACCOUNT_ID" } });

  if (!tokenSetting || !accountSetting) {
    throw new CloudflareError(400, "Cloudflare credentials not configured in settings.");
  }

  return {
    token: decrypt(tokenSetting.value),
    accountId: decrypt(accountSetting.value),
  };
}

function isTimeoutOrNetworkError(err: unknown): boolean {
  if (err instanceof CloudflareError) return false;
  if (err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError")) return true;
  if (err instanceof TypeError) return true;
  return err instanceof Error && /timeout|abort|network|fetch/i.test(err.message);
}

async function fetchCFRaw<T>(
  endpoint: string,
  method: "GET" | "POST" | "DELETE" | "PUT" | "PATCH",
  body?: unknown,
  options?: CloudflareOptions,
): Promise<{ result: T; result_info?: { total_pages?: number } }> {
  const auth = await getCloudflareAuth(options);
  const fetchFn = options?.fetchFn ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const isSafe = method === "GET";
  const maxRetries = isSafe ? (options?.maxRetries ?? 2) : 0;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchFn(`${CF_API_BASE}${endpoint}`, {
        method,
        headers: {
          Authorization: `Bearer ${auth.token}`,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });

      const retryAfterRaw = response.headers.get("retry-after");
      const retryAfterSeconds = retryAfterRaw ? Number(retryAfterRaw) : undefined;
      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        result?: T;
        result_info?: { total_pages?: number };
        errors?: Array<{ code?: number; message?: string }>;
      };

      if (response.ok && data.success) {
        return { result: data.result as T, result_info: data.result_info };
      }

      const firstError = data.errors?.[0];
      const message = firstError?.message || `Cloudflare API Error (${response.status})`;
      const cfErr = new CloudflareError(response.status, message, retryAfterSeconds, firstError?.code);

      if (response.status === 401 || response.status === 403) {
        throw cfErr;
      }

      const retryableStatus = response.status === 429 || response.status >= 500;
      if (isSafe && retryableStatus && attempt < maxRetries) {
        const delayMs = Math.min((retryAfterSeconds ?? 0) * 1000 || 50 * (attempt + 1), 2000);
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        lastError = cfErr;
        continue;
      }

      throw cfErr;
    } catch (err) {
      if (err instanceof CloudflareError) throw err;
      lastError = err;
      if (isSafe && isTimeoutOrNetworkError(err) && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        continue;
      }
      if (isTimeoutOrNetworkError(err)) {
        throw new CloudflareError(504, "Cloudflare request timed out or network failed.");
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new CloudflareError(502, "Cloudflare request failed.");
}

async function findZoneByName(domainName: string, options?: CloudflareOptions): Promise<CloudflareZone | null> {
  const auth = await getCloudflareAuth(options);
  const { result } = await fetchCFRaw<CloudflareZone[]>(
    `/zones?name=${encodeURIComponent(domainName)}&account.id=${encodeURIComponent(auth.accountId)}`,
    "GET",
    undefined,
    options,
  );
  return result.find((z) => z.name.toLowerCase() === domainName.toLowerCase()) ?? null;
}

export async function createZone(domainName: string, options?: CloudflareOptions): Promise<CloudflareZone> {
  const auth = await getCloudflareAuth(options);
  try {
    const { result } = await fetchCFRaw<CloudflareZone>(
      "/zones",
      "POST",
      {
        name: domainName,
        account: { id: auth.accountId },
        jump_start: true,
      },
      options,
    );
    return result;
  } catch (err) {
    const shouldReconcile =
      (err instanceof CloudflareError && (err.status === 504 || err.status >= 500 || err.code === 1061)) ||
      isTimeoutOrNetworkError(err);
    if (shouldReconcile) {
      const existing = await findZoneByName(domainName, options).catch(() => null);
      if (existing) return existing;
    }
    throw err;
  }
}

export async function getZone(zoneId: string, options?: CloudflareOptions): Promise<CloudflareZone> {
  const { result } = await fetchCFRaw<CloudflareZone>(`/zones/${zoneId}`, "GET", undefined, options);
  return result;
}

export async function getDnsRecords(zoneId: string, options?: CloudflareOptions): Promise<CloudflareDnsRecord[]> {
  const { result } = await fetchCFRaw<CloudflareDnsRecord[]>(`/zones/${zoneId}/dns_records`, "GET", undefined, options);
  return result;
}

export async function createDnsRecord(
  zoneId: string,
  record: DnsRecordInput,
  options?: CloudflareOptions,
): Promise<CloudflareDnsRecord> {
  const parsed = dnsRecordInputSchema.safeParse(record);
  if (!parsed.success) {
    throw new CloudflareError(400, parsed.error.issues[0]?.message || "Invalid DNS record");
  }

  try {
    const { result } = await fetchCFRaw<CloudflareDnsRecord>(
      `/zones/${zoneId}/dns_records`,
      "POST",
      parsed.data,
      options,
    );
    return result;
  } catch (err) {
    const ambiguous =
      (err instanceof CloudflareError && (err.status === 504 || err.status >= 500)) ||
      isTimeoutOrNetworkError(err);
    if (ambiguous) {
      const records = await getDnsRecords(zoneId, options).catch(() => []);
      const match = records.find(
        (r) =>
          r.type === parsed.data.type &&
          r.name.toLowerCase() === parsed.data.name.toLowerCase() &&
          r.content === parsed.data.content,
      );
      if (match) return match;
    }
    throw err;
  }
}

export async function deleteDnsRecord(
  zoneId: string,
  recordId: string,
  options?: CloudflareOptions,
): Promise<{ id: string }> {
  try {
    const { result } = await fetchCFRaw<{ id: string }>(
      `/zones/${zoneId}/dns_records/${recordId}`,
      "DELETE",
      undefined,
      options,
    );
    return result;
  } catch (err) {
    if (err instanceof CloudflareError && err.status === 404) {
      return { id: recordId };
    }
    throw err;
  }
}

export async function listZones(options?: CloudflareOptions): Promise<CloudflareZone[]> {
  const auth = await getCloudflareAuth(options);
  const allZones: CloudflareZone[] = [];
  let page = 1;
  let totalPages = 1;

  do {
    const { result, result_info } = await fetchCFRaw<CloudflareZone[]>(
      `/zones?account.id=${encodeURIComponent(auth.accountId)}&per_page=50&page=${page}`,
      "GET",
      undefined,
      options,
    );
    if (Array.isArray(result)) {
      allZones.push(...result);
    }
    totalPages = result_info?.total_pages || 1;
    page++;
  } while (page <= totalPages);

  return allZones;
}

export async function syncZonesFromCloudflare(options?: CloudflareOptions) {
  const zones = await listZones(options);
  let syncedCount = 0;
  let updatedCount = 0;

  for (const zone of zones) {
    const existingDomain = await prisma.domain.findUnique({
      where: { name: zone.name },
    });

    let status: DomainStatus = "PENDING";
    if (zone.status === "active") status = "ACTIVE";
    else if (zone.status === "moved") status = "MOVED";

    if (existingDomain) {
      await prisma.domain.update({
        where: { id: existingDomain.id },
        data: {
          zoneId: zone.id,
          status,
        },
      });
      updatedCount++;
    } else {
      await prisma.domain.create({
        data: {
          name: zone.name,
          zoneId: zone.id,
          status,
          projectId: null,
        },
      });
      syncedCount++;
    }
  }

  return { syncedCount, updatedCount, total: zones.length };
}
