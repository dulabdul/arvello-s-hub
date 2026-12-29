"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/States";
import { errorText, sendJson } from "@/lib/client/api";
import { formatDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";

type Transaction = {
  id: string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  currency: string;
  category: string;
  description: string | null;
  date: Date | string;
  invoiceId: string | null;
};

const PAGE_SIZE = 10;
const SORTS: Record<string, { label: string; compare: (a: Transaction, b: Transaction) => number }> = {
  newest: { label: "Terbaru", compare: (a, b) => +new Date(b.date) - +new Date(a.date) },
  oldest: { label: "Terlama", compare: (a, b) => +new Date(a.date) - +new Date(b.date) },
  largest: { label: "Nominal terbesar", compare: (a, b) => b.amount - a.amount },
  smallest: { label: "Nominal terkecil", compare: (a, b) => a.amount - b.amount },
};
const INITIAL = { search: "", type: "ALL", category: "ALL", sort: "newest", page: 1 };

export function TransactionList({ transactions }: { transactions: Transaction[] }) {
  const router = useRouter();
  const [view, setView] = useState(INITIAL);
  const [toDelete, setToDelete] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState(false);
  const filterBy = (patch: Partial<typeof INITIAL>) => setView((current) => ({ ...current, page: 1, ...patch }));

  const categories = useMemo(() => [...new Set(transactions.map((item) => item.category))].sort(), [transactions]);
  const matches = useMemo(() => {
    const query = view.search.trim().toLowerCase();
    return transactions
      .filter(
        (item) =>
          (view.type === "ALL" || item.type === view.type) &&
          (view.category === "ALL" || item.category === view.category) &&
          (!query || `${item.description ?? ""} ${item.category} ${item.amount}`.toLowerCase().includes(query)),
      )
      .sort(SORTS[view.sort].compare);
  }, [transactions, view]);

  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(view.page, pages);

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await sendJson(`/api/finance/transactions/${toDelete.id}`, "DELETE");
      toast.success("Transaksi dihapus.");
      setToDelete(null);
      router.refresh();
    } catch (error) {
      toast.error(errorText(error, "Transaksi gagal dihapus. Periksa koneksi, lalu coba lagi."));
    } finally {
      setDeleting(false);
    }
  };

  const columns: Column<Transaction>[] = [
    {
      header: "Keterangan",
      track: "minmax(0,1fr)",
      narrow: "title",
      cell: (item) => (
        <>
          <p className="font-medium text-brand-text">{item.description || item.category}</p>
          {item.description && <p className="text-brand-muted">{item.category}</p>}
        </>
      ),
    },
    {
      header: "Tanggal",
      track: "auto",
      narrow: "line",
      cell: (item) => <span className="tabular-nums text-brand-text">{formatDate(item.date)}</span>,
    },
    {
      header: "Nominal",
      track: "auto",
      narrow: "aside",
      align: "right",
      cell: (item) => (
        <span
          className={`whitespace-nowrap font-semibold tabular-nums ${item.type === "INCOME" ? "text-brand-success" : "text-brand-text"}`}
        >
          <span className="sr-only">{item.type === "INCOME" ? "Masuk " : "Keluar "}</span>
          <span aria-hidden="true">{item.type === "INCOME" ? "+" : "-"}</span>
          {formatCurrency(item.amount, item.currency)}
        </span>
      ),
    },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (item) => (
        <RowActions>
          {item.invoiceId ? (
            <Link
              href={`/invoices?invoiceId=${item.invoiceId}`}
              className="inline-flex min-h-11 items-center text-brand-primary underline underline-offset-4 md:min-h-9"
            >
              Buka invoice
            </Link>
          ) : (
            <IconButton label={`Hapus transaksi ${item.description || item.category}`} tone="danger" onClick={() => setToDelete(item)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          )}
        </RowActions>
      ),
    },
  ];

  if (transactions.length === 0) {
    return (
      <EmptyState
        title="Belum ada transaksi di periode ini"
        description="Pembayaran invoice tercatat otomatis. Biaya dan pemasukan lain dicatat lewat tombol Catat transaksi."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 @md:grid-cols-2 @4xl:grid-cols-[minmax(0,1fr)_10rem_12rem_12rem]">
        <Input label="Cari transaksi" type="search" value={view.search} onChange={(e) => filterBy({ search: e.target.value })} />
        <Select
          label="Jenis"
          value={view.type}
          onChange={(e) => filterBy({ type: e.target.value })}
          options={[
            { value: "ALL", label: "Semua" },
            { value: "INCOME", label: "Masuk" },
            { value: "EXPENSE", label: "Keluar" },
          ]}
        />
        <Select
          label="Kategori"
          value={view.category}
          onChange={(e) => filterBy({ category: e.target.value })}
          options={[{ value: "ALL", label: "Semua kategori" }, ...categories.map((name) => ({ value: name, label: name }))]}
        />
        <Select
          label="Urutkan"
          value={view.sort}
          onChange={(e) => filterBy({ sort: e.target.value })}
          options={Object.entries(SORTS).map(([value, { label }]) => ({ value, label }))}
        />
      </div>

      {matches.length === 0 ? (
        <EmptyState
          title="Tidak ada transaksi yang cocok"
          description="Ubah kata kunci atau saringannya."
          action={
            <Button variant="outline" onClick={() => setView(INITIAL)}>
              Hapus saringan
            </Button>
          }
        />
      ) : (
        <DataTable
          label="Daftar transaksi"
          columns={columns}
          rows={matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
          rowKey={(item) => item.id}
        />
      )}

      {pages > 1 && (
        <nav aria-label="Halaman transaksi" className="flex items-center justify-between text-sm text-brand-muted">
          <p aria-live="polite">
            {(page - 1) * PAGE_SIZE + 1} sampai {Math.min(page * PAGE_SIZE, matches.length)} dari {matches.length} transaksi
          </p>
          <div className="flex gap-1">
            <IconButton label="Halaman sebelumnya" disabled={page === 1} onClick={() => setView({ ...view, page: page - 1 })}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </IconButton>
            <IconButton label="Halaman berikutnya" disabled={page === pages} onClick={() => setView({ ...view, page: page + 1 })}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </div>
        </nav>
      )}

      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        title="Hapus transaksi?"
        description={
          toDelete
            ? `${toDelete.description || toDelete.category}, ${formatCurrency(toDelete.amount, toDelete.currency)}. Catatan ini hilang permanen.`
            : ""
        }
        confirmText="Hapus transaksi"
        loading={deleting}
      />
    </div>
  );
}
