import { prisma } from "@/lib/db/prisma";

export const EXPORTABLE_ENTITIES = ["clients", "projects", "invoices", "transactions"] as const;
export type ExportEntity = (typeof EXPORTABLE_ENTITIES)[number];
export type ExportFormat = "csv" | "json";

export function isExportEntity(value: string): value is ExportEntity {
  return (EXPORTABLE_ENTITIES as readonly string[]).includes(value);
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw =
    value instanceof Date
      ? value.toISOString()
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  const trimmedStart = raw.replace(/^[\t\r\n ]+/, "");
  const safe = /^[=+\-@]/.test(trimmedStart) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function serializeCsv(columns: string[], rows: Record<string, unknown>[]): string {
  const header = columns.map(escapeCsvCell).join(",");
  const lines = rows.map((row) => columns.map((col) => escapeCsvCell(row[col])).join(","));
  return [header, ...lines].join("\n");
}

function isoOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export async function exportEntityData(entity: ExportEntity, format: ExportFormat) {
  let columns: string[] = [];
  let rows: Record<string, unknown>[] = [];

  if (entity === "clients") {
    columns = ["id", "name", "company", "email", "phone", "leadSource", "notes", "createdAt", "updatedAt"];
    const data = await prisma.client.findMany({
      select: {
        id: true,
        name: true,
        company: true,
        email: true,
        phone: true,
        leadSource: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    rows = data.map((c) => ({
      ...c,
      createdAt: isoOrNull(c.createdAt),
      updatedAt: isoOrNull(c.updatedAt),
    }));
  } else if (entity === "projects") {
    columns = [
      "id",
      "clientId",
      "proposalId",
      "name",
      "status",
      "contractType",
      "value",
      "currency",
      "isPublished",
      "startDate",
      "deadline",
      "createdAt",
      "updatedAt",
    ];
    const data = await prisma.project.findMany({
      select: {
        id: true,
        clientId: true,
        proposalId: true,
        name: true,
        status: true,
        contractType: true,
        value: true,
        currency: true,
        isPublished: true,
        startDate: true,
        deadline: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    rows = data.map((p) => ({
      ...p,
      startDate: isoOrNull(p.startDate),
      deadline: isoOrNull(p.deadline),
      createdAt: isoOrNull(p.createdAt),
      updatedAt: isoOrNull(p.updatedAt),
    }));
  } else if (entity === "invoices") {
    columns = [
      "id",
      "number",
      "clientId",
      "projectId",
      "status",
      "currency",
      "subtotal",
      "tax",
      "discount",
      "total",
      "dueDate",
      "sentAt",
      "paidAt",
      "createdAt",
      "updatedAt",
    ];
    const data = await prisma.invoice.findMany({
      select: {
        id: true,
        number: true,
        clientId: true,
        projectId: true,
        status: true,
        currency: true,
        subtotal: true,
        tax: true,
        discount: true,
        total: true,
        items: true,
        dueDate: true,
        sentAt: true,
        paidAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    rows = data.map((inv) => ({
      ...inv,
      dueDate: isoOrNull(inv.dueDate),
      sentAt: isoOrNull(inv.sentAt),
      paidAt: isoOrNull(inv.paidAt),
      createdAt: isoOrNull(inv.createdAt),
      updatedAt: isoOrNull(inv.updatedAt),
    }));
  } else {
    columns = [
      "id",
      "invoiceId",
      "type",
      "amount",
      "currency",
      "category",
      "description",
      "date",
      "paymentKey",
      "paymentNote",
      "voidedAt",
      "voidReason",
      "createdAt",
      "updatedAt",
    ];
    const data = await prisma.transaction.findMany({
      select: {
        id: true,
        invoiceId: true,
        type: true,
        amount: true,
        currency: true,
        category: true,
        description: true,
        date: true,
        paymentKey: true,
        paymentNote: true,
        voidedAt: true,
        voidReason: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { date: "desc" },
    });
    rows = data.map((t) => ({
      ...t,
      date: isoOrNull(t.date),
      voidedAt: isoOrNull(t.voidedAt),
      createdAt: isoOrNull(t.createdAt),
      updatedAt: isoOrNull(t.updatedAt),
    }));
  }

  const body =
    format === "csv"
      ? serializeCsv(columns, rows)
      : JSON.stringify({ entity, count: rows.length, exportedAt: new Date().toISOString(), rows }, null, 2);

  return {
    entity,
    format,
    count: rows.length,
    rows,
    body,
    contentType: format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
    filename: `${entity}_${Date.now()}.${format}`,
  };
}
