"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, FileDown, Mail, MessageCircle, Pencil, Plus, Receipt, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { InvoiceFormModal } from "@/components/modules/InvoiceFormModal";
import { InvoicePaymentModal } from "@/components/modules/InvoicePaymentModal";
import { SendInvoiceEmailModal } from "@/components/modules/SendInvoiceEmailModal";
import { Topbar } from "@/components/modules/Topbar";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { FilterTabs } from "@/components/ui/FilterTabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { DEFAULT_BUSINESS_PROFILE } from "@/lib/business";
import { downloadInvoicePdf } from "@/lib/client/pdf";
import { fetchJsonCached, getCached, invalidateCache } from "@/lib/client/queryCache";
import { formatDate, relativeDay } from "@/lib/dates";
import type { ClientData, InvoiceData, ProjectData } from "@/lib/db/store";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { invoiceReminderMessage, whatsappUrl } from "@/lib/whatsapp";
import { invoiceBadge } from "@/types/status";

type Filter = "ALL" | "OPEN" | "OVERDUE" | "DRAFT" | "PAID";

const isOverdue = (invoice: InvoiceData) => invoice.overdue || invoice.status === "OVERDUE";
const isOpen = (invoice: InvoiceData) => invoice.status !== "DRAFT" && invoice.status !== "PAID";

const FILTERS: Record<Filter, { label: string; match: (invoice: InvoiceData) => boolean; empty: string }> = {
  ALL: { label: "Semua", match: () => true, empty: "" },
  OPEN: { label: "Belum lunas", match: isOpen, empty: "Semua invoice yang terbit sudah lunas." },
  OVERDUE: {
    label: "Lewat tempo",
    match: (invoice) => isOpen(invoice) && isOverdue(invoice),
    empty: "Tidak ada invoice yang lewat jatuh tempo.",
  },
  DRAFT: {
    label: "Draf",
    match: (invoice) => invoice.status === "DRAFT",
    empty: "Draf muncul di sini saat Anda menyimpannya, menagih milestone, atau saat tagihan rutin jatuh tanggal.",
  },
  PAID: { label: "Lunas", match: (invoice) => invoice.status === "PAID", empty: "Belum ada invoice yang lunas." },
};

function statusBadge(invoice: InvoiceData) {
  return invoiceBadge({
    status: invoice.status,
    overdue: isOpen(invoice) && isOverdue(invoice),
    partial: invoice.paymentState === "PARTIAL",
  });
}

function sumByCurrency(invoices: InvoiceData[]): string {
  const totals = new Map<string, number>();
  for (const invoice of invoices) {
    totals.set(invoice.currency, (totals.get(invoice.currency) ?? 0) + (invoice.remainingAmount ?? invoice.total));
  }
  return [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => formatCurrency(amount, currency)).join(" dan ") || formatCurrency(0);
}

function InvoicesContent() {
  const router = useRouter();
  const params = useSearchParams();
  const handledParams = useRef(false);
  const [invoices, setInvoices] = useState<InvoiceData[] | null>(() => getCached<InvoiceData[]>("/api/invoices") ?? null);
  const [clients, setClients] = useState<ClientData[]>([]);
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [dueDays, setDueDays] = useState(DEFAULT_BUSINESS_PROFILE.invoiceDueDays);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [form, setForm] = useState<{ draft?: InvoiceData; clientId?: string; projectId?: string } | null>(null);
  const [payment, setPayment] = useState<{ invoice: InvoiceData; mode: "partial" | "settle" } | null>(null);
  const [toEmail, setToEmail] = useState<InvoiceData | null>(null);
  const [toDelete, setToDelete] = useState<InvoiceData | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [invoiceData, clientData, projectData, business] = await Promise.all([
        fetchJsonCached<InvoiceData[]>("/api/invoices", true),
        fetchJsonCached<ClientData[]>("/api/clients"),
        fetchJsonCached<ProjectData[]>("/api/projects?lite=1", true),
        fetchJsonCached<{ invoiceDueDays: number }>("/api/settings/business"),
      ]);
      setInvoices(invoiceData);
      setClients(clientData);
      setProjects(projectData);
      setDueDays(business.invoiceDueDays);
      setFailed(false);
      return invoiceData;
    } catch {
      setFailed(true);
      return null;
    }
  }, []);

  useEffect(() => {
    void load().then((loaded) => {
      if (!loaded || handledParams.current) return;
      handledParams.current = true;
      const invoice = loaded.find((item) => item.id === params.get("invoiceId"));
      const projectId = params.get("projectId") ?? undefined;
      if (invoice?.status === "DRAFT") setForm({ draft: invoice });
      else if (invoice) setPayment({ invoice, mode: "partial" });
      else if (params.get("action") === "new" || projectId) {
        setForm({ clientId: params.get("clientId") ?? undefined, projectId });
      }
      // The link has done its job. Leaving it in the URL would reopen the dialog on every reload.
      if (params.size > 0) router.replace("/invoices", { scroll: false });
    });
  }, [load, params, router]);

  const refresh = () => {
    invalidateCache("/api/");
    void load();
  };

  const publish = async (invoice: InvoiceData) => {
    setBusyId(invoice.id);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "UNPAID" }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error);
      toast.success(`${invoice.number} diterbitkan. Sekarang bisa dikirim ke klien.`);
      refresh();
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "Invoice belum terbit. Coba lagi.");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusyId(toDelete.id);
    try {
      const res = await fetch(`/api/invoices/${toDelete.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error);
      toast.success(`${toDelete.number} dihapus.`);
      setToDelete(null);
      refresh();
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "Muat ulang halaman untuk memeriksa apakah invoice sudah dihapus.");
    } finally {
      setBusyId(null);
    }
  };

  const download = (invoice: InvoiceData) =>
    downloadInvoicePdf(invoice).catch((error) =>
      toast.error((error instanceof Error && error.message) || "PDF gagal dibuat. Coba lagi."),
    );

  const menuItems = (invoice: InvoiceData): ActionMenuItem[] => [
    { label: "Unduh PDF", icon: FileDown, onSelect: () => void download(invoice) },
    ...(invoice.status === "DRAFT"
      ? [{ label: "Ubah draf", icon: Pencil, onSelect: () => setForm({ draft: invoice }) }]
      : [{ label: "Kirim lewat email", icon: Mail, onSelect: () => setToEmail(invoice) }]),
    ...(isOpen(invoice)
      ? [
          {
            label: "Ingatkan lewat WhatsApp",
            icon: MessageCircle,
            newTab: true,
            href: whatsappUrl(
              invoice.clientPhone,
              invoiceReminderMessage({
                ...invoice,
                remaining: invoice.remainingAmount ?? invoice.total,
                overdue: Boolean(isOverdue(invoice)),
              }),
            ),
          },
          { label: "Lunasi sekaligus", icon: Check, onSelect: () => setPayment({ invoice, mode: "settle" as const }) },
        ]
      : []),
    ...(invoice.status === "PAID"
      ? [{ label: "Riwayat pembayaran", icon: Receipt, onSelect: () => setPayment({ invoice, mode: "partial" as const }) }]
      : []),
    { label: "Hapus invoice", icon: Trash2, tone: "danger", onSelect: () => setToDelete(invoice) },
  ];

  const columns: Column<InvoiceData>[] = [
    {
      header: "Invoice",
      track: "minmax(0,1.4fr)",
      narrow: "title",
      cell: (invoice) => (
        <>
          <p className="font-semibold tabular-nums text-brand-text">{invoice.number}</p>
          <p className="text-brand-text">{invoice.clientCompany || invoice.clientName}</p>
          <p className="text-brand-muted">{invoice.projectName}</p>
        </>
      ),
    },
    {
      header: "Jatuh tempo",
      track: "auto",
      narrow: "line",
      cell: (invoice) => (
        <span className="tabular-nums text-brand-text">
          {formatDate(invoice.dueDate)}
          {isOpen(invoice) && (
            <span className={`ml-1.5 @4xl:ml-0 @4xl:block ${isOverdue(invoice) ? "text-brand-danger" : "text-brand-muted"}`}>
              {relativeDay(invoice.dueDate)}
            </span>
          )}
        </span>
      ),
    },
    {
      header: "Status",
      track: "auto",
      narrow: "line",
      cell: (invoice) => {
        const status = statusBadge(invoice);
        return <Badge tone={status.tone}>{status.label}</Badge>;
      },
    },
    {
      header: "Nilai",
      track: "auto",
      narrow: "aside",
      align: "right",
      cell: (invoice) => (
        <div className="whitespace-nowrap tabular-nums">
          <p className="font-semibold text-brand-text">{formatCurrency(invoice.total, invoice.currency)}</p>
          {invoice.paymentState === "PARTIAL" && (
            <p className="text-brand-muted">Sisa {formatCurrency(invoice.remainingAmount ?? 0, invoice.currency)}</p>
          )}
        </div>
      ),
    },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (invoice) => (
        <RowActions>
          {invoice.status === "DRAFT" && (
            <Button
              size="sm"
              variant="outline"
              icon={<Send className="h-4 w-4" />}
              loading={busyId === invoice.id && !toDelete}
              onClick={() => publish(invoice)}
            >
              Terbitkan
            </Button>
          )}
          {isOpen(invoice) && (
            <Button size="sm" variant="outline" onClick={() => setPayment({ invoice, mode: "partial" })}>
              Catat bayar
            </Button>
          )}
          <ActionMenu label={`Aksi lain untuk ${invoice.number}`} items={menuItems(invoice)} />
        </RowActions>
      ),
    },
  ];

  const visible = useMemo(() => invoices?.filter(FILTERS[filter].match) ?? [], [invoices, filter]);
  const open = invoices?.filter(isOpen) ?? [];
  const overdue = open.filter(isOverdue);

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title="Invoice"
        subtitle="Tagihan ke klien, pembayaran masuk, dan pengingat."
        actions={
          <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setForm({})}>
            <span>
              Buat<span className="hidden @lg:inline"> invoice</span>
            </span>
          </Button>
        }
      />
      <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 @lg:px-6">
        {invoices === null && !failed && <LoadingState label="Memuat invoice..." />}
        {failed && (
          <ErrorState title="Daftar invoice gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />
        )}
        {!failed && invoices?.length === 0 && (
          <EmptyState
            title="Belum ada invoice"
            description="Buat tagihan pertama dari proyek yang sudah ada. Nilainya terisi dari nilai proyek."
            action={<Button onClick={() => setForm({})}>Buat invoice</Button>}
          />
        )}
        {!failed && invoices && invoices.length > 0 && (
          <>
            <div>
              <p className="text-sm text-brand-muted">Belum dibayar klien</p>
              <p className="text-3xl font-bold tabular-nums text-brand-text">{sumByCurrency(open)}</p>
              {overdue.length > 0 && (
                <p className="mt-1 text-sm text-brand-danger">
                  {overdue.length} invoice lewat jatuh tempo, senilai {sumByCurrency(overdue)}.
                </p>
              )}
            </div>
            <FilterTabs
              label="Saring invoice"
              value={filter}
              onChange={setFilter}
              options={(Object.keys(FILTERS) as Filter[]).map((key) => ({
                value: key,
                label: FILTERS[key].label,
                count: invoices.filter(FILTERS[key].match).length,
              }))}
            />
            {visible.length > 0 ? (
              <DataTable label="Daftar invoice" columns={columns} rows={visible} rowKey={(invoice) => invoice.id} />
            ) : (
              <EmptyState
                title={`Tidak ada invoice di "${FILTERS[filter].label}"`}
                description={FILTERS[filter].empty}
                action={
                  <Button variant="outline" onClick={() => setFilter("ALL")}>
                    Lihat semua invoice
                  </Button>
                }
              />
            )}
          </>
        )}
      </div>

      {form && (
        <InvoiceFormModal
          draft={form.draft}
          initialClientId={form.clientId}
          initialProjectId={form.projectId}
          clients={clients}
          projects={projects}
          dueDays={dueDays}
          onClose={() => setForm(null)}
          onSaved={refresh}
        />
      )}
      {payment && (
        <InvoicePaymentModal
          key={payment.invoice.id}
          invoice={payment.invoice}
          settle={payment.mode === "settle"}
          onClose={() => setPayment(null)}
          onSaved={refresh}
        />
      )}
      {toEmail && <SendInvoiceEmailModal invoice={toEmail} onClose={() => setToEmail(null)} onQueued={refresh} />}
      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        title={`Hapus ${toDelete?.number}?`}
        description="Invoice hilang permanen dan nomornya tidak dicatat lagi. Invoice yang punya riwayat pembayaran tidak bisa dihapus."
        confirmText="Hapus invoice"
        loading={busyId !== null}
      />
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<LoadingState label="Memuat invoice..." />}>
      <InvoicesContent />
    </Suspense>
  );
}
