export type ProjectStatus = "LEAD" | "NEGOTIATION" | "IN_PROGRESS" | "REVIEW" | "COMPLETED" | "CANCELLED";
export type InvoiceStatus = "DRAFT" | "SENT" | "UNPAID" | "PAID" | "OVERDUE";
export type ProposalStatus = "DRAFT" | "SENT" | "VIEWED" | "ACCEPTED" | "REJECTED";
export type ContractType = "FIXED" | "HOURLY";

export type Tone = "neutral" | "primary" | "success" | "warning" | "danger";

export const TONE_CLASS: Record<Tone, string> = {
  neutral: "border-brand-border bg-brand-text/5 text-brand-muted",
  primary: "border-brand-primary/25 bg-brand-primary/10 text-brand-primary",
  success: "border-brand-success/25 bg-brand-success/10 text-brand-success",
  warning: "border-brand-warning/25 bg-brand-warning/10 text-brand-warning",
  danger: "border-brand-danger/25 bg-brand-danger/10 text-brand-danger",
};

export interface StatusMeta {
  label: string;
  tone: Tone;
}

export const PROJECT_STATUS_MAP: Record<ProjectStatus, StatusMeta> = {
  LEAD: { label: "Calon", tone: "neutral" },
  NEGOTIATION: { label: "Negosiasi", tone: "warning" },
  IN_PROGRESS: { label: "Berjalan", tone: "primary" },
  REVIEW: { label: "Ditinjau", tone: "primary" },
  COMPLETED: { label: "Selesai", tone: "success" },
  CANCELLED: { label: "Dibatalkan", tone: "danger" },
};

export const INVOICE_STATUS_MAP: Record<InvoiceStatus, StatusMeta> = {
  DRAFT: { label: "Draf", tone: "neutral" },
  SENT: { label: "Terkirim", tone: "primary" },
  UNPAID: { label: "Belum dibayar", tone: "warning" },
  PAID: { label: "Lunas", tone: "success" },
  OVERDUE: { label: "Lewat tempo", tone: "danger" },
};

export const PROPOSAL_STATUS_MAP: Record<ProposalStatus, StatusMeta> = {
  DRAFT: { label: "Draf", tone: "neutral" },
  SENT: { label: "Dikirim", tone: "primary" },
  VIEWED: { label: "Dilihat", tone: "warning" },
  ACCEPTED: { label: "Diterima", tone: "success" },
  REJECTED: { label: "Ditolak", tone: "danger" },
};

/** What an invoice looks like to the owner: overdue first, then partly paid, then the stored status. */
export function invoiceBadge({ status, overdue, partial }: { status: InvoiceStatus; overdue: boolean; partial: boolean }): StatusMeta {
  if (overdue) return INVOICE_STATUS_MAP.OVERDUE;
  return partial ? { label: "Dibayar sebagian", tone: "primary" } : INVOICE_STATUS_MAP[status];
}
