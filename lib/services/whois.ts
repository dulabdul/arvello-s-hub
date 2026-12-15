import { execFile } from "child_process";
import { promisify } from "util";
import { prisma } from "@/lib/db/prisma";

const execFileAsync = promisify(execFile);

const DOMAIN_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export interface WhoisResult {
  domain: string;
  matchedRegistrar: string | null;
  rawRegistrar: string | null;
  expiresAt: string | null;
  createdAt: string | null;
  success: boolean;
  error?: string;
}

export type WhoisRunner = (domain: string) => Promise<string>;

const REGISTRAR_MAPPINGS: { pattern: RegExp; name: string }[] = [
  { pattern: /namecheap/i, name: "Namecheap" },
  { pattern: /godaddy/i, name: "GoDaddy" },
  { pattern: /cloudflare/i, name: "Cloudflare" },
  { pattern: /hostinger/i, name: "Hostinger" },
  { pattern: /rumahweb|digital registra/i, name: "RumahWeb" },
  { pattern: /niagahoster|ardh global/i, name: "Niagahoster" },
  { pattern: /domainesia/i, name: "DomaiNesia" },
  { pattern: /porkbun/i, name: "Porkbun" },
  { pattern: /qwords/i, name: "Qwords" },
  { pattern: /dynadot/i, name: "Dynadot" },
  { pattern: /tucows/i, name: "Tucows" },
  { pattern: /gandi/i, name: "Gandi" },
];

const defaultWhoisRunner: WhoisRunner = async (cleanDomain) => {
  const { stdout } = await execFileAsync("whois", [cleanDomain], {
    timeout: 10_000,
    maxBuffer: 1024 * 512,
  });
  return stdout;
};

export async function lookupWhois(
  domainName: string,
  runner: WhoisRunner = defaultWhoisRunner,
): Promise<WhoisResult> {
  const cleanDomain = domainName
    .toLowerCase()
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?/, "")
    .split("/")[0];

  if (!DOMAIN_REGEX.test(cleanDomain)) {
    return {
      domain: cleanDomain,
      matchedRegistrar: null,
      rawRegistrar: null,
      expiresAt: null,
      createdAt: null,
      success: false,
      error: "Format nama domain tidak valid.",
    };
  }

  try {
    const raw = await runner(cleanDomain);
    const domainSection = raw.includes("Domain Name:")
      ? raw.slice(raw.indexOf("Domain Name:"))
      : raw;

    const expiryMatch =
      domainSection.match(
        /(?:Registry Expiry Date|Registrar Registration Expiration Date|Expiration Date|Registry Expiry|paid-till|expire-date|renewal date):\s*([^\r\n]+)/i,
      ) ||
      raw.match(
        /(?:Registry Expiry Date|Registrar Registration Expiration Date|Expiration Date|paid-till|expire-date):\s*([^\r\n]+)/i,
      );

    let expiresAt: string | null = null;
    if (expiryMatch) {
      const parsed = new Date(expiryMatch[1].trim());
      if (!isNaN(parsed.getTime())) {
        expiresAt = parsed.toISOString();
      }
    }

    const creationMatch = domainSection.match(
      /(?:Creation Date|Created Date|Created on|Registration Date|Registration Time):\s*([^\r\n]+)/i,
    );

    let createdAt: string | null = null;
    if (creationMatch) {
      const parsed = new Date(creationMatch[1].trim());
      if (!isNaN(parsed.getTime())) {
        createdAt = parsed.toISOString();
      }
    }

    const regMatch =
      domainSection.match(/(?:Registrar:|Sponsoring Registrar:|Registrar Name:)\s*([^\r\n]+)/i) ||
      raw.match(/(?:Registrar:|Sponsoring Registrar:)\s*([^\r\n]+)/i);

    const rawRegistrar: string | null = regMatch ? regMatch[1].trim() : null;
    let matchedRegistrar: string | null = null;

    if (rawRegistrar) {
      for (const mapping of REGISTRAR_MAPPINGS) {
        if (mapping.pattern.test(rawRegistrar)) {
          matchedRegistrar = mapping.name;
          break;
        }
      }
      if (!matchedRegistrar) {
        matchedRegistrar = rawRegistrar
          .replace(/,?\s*(Inc\.|LLC|Ltd\.|GmbH|Operations|UAB).*$/i, "")
          .trim();
      }
    }

    return {
      domain: cleanDomain,
      matchedRegistrar,
      rawRegistrar,
      expiresAt,
      createdAt,
      success: !!(matchedRegistrar || expiresAt),
    };
  } catch (err) {
    return {
      domain: cleanDomain,
      matchedRegistrar: null,
      rawRegistrar: null,
      expiresAt: null,
      createdAt: null,
      success: false,
      error: err instanceof Error ? err.message : "Gagal melakukan lookup WHOIS",
    };
  }
}

export async function applyWhoisLookupToDomain(
  domainId: string,
  runner: WhoisRunner = defaultWhoisRunner,
) {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain) {
    throw new Error("Domain tidak ditemukan");
  }

  const whois = await lookupWhois(domain.name, runner);
  if (!whois.success) {
    return { domain, whois, updated: false };
  }

  const updateData: { registrar?: string; expiresAt?: Date; createdAt?: Date } = {};
  if (whois.matchedRegistrar) updateData.registrar = whois.matchedRegistrar;
  if (whois.expiresAt) updateData.expiresAt = new Date(whois.expiresAt);
  if (whois.createdAt) updateData.createdAt = new Date(whois.createdAt);

  if (Object.keys(updateData).length === 0) {
    return { domain, whois, updated: false };
  }

  const updated = await prisma.domain.update({
    where: { id: domainId },
    data: updateData,
  });

  return { domain: updated, whois, updated: true };
}
