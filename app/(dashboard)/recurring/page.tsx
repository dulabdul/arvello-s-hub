"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Pause, Pencil, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { INTERVAL_LABEL, RecurringFormModal, type RecurringValues } from "@/components/modules/RecurringFormModal";
import { Topbar } from "@/components/modules/Topbar";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { errorText, sendJson } from "@/lib/client/api";
import { formatDate, relativeDay, wibDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";

interface RecurringRow extends RecurringValues {
  id: string;
  project: { id: string; name: string; client: { name: string } } | null;
  domain: { id: string; name: string } | null;
}

export default function RecurringPage() {
  const router = useRouter();
  const [rows, setRows] = useState<RecurringRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<Partial<RecurringValues> | null>(null);
  const [toDelete, setToDelete] = useState<RecurringRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/recurring", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data: RecurringRow[] = await res.json();
      setRows(data.map((row) => ({ ...row, nextDate: wibDate(row.nextDate) })));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (row: RecurringRow, action: () => Promise<void>, fallback: string) => {
    setBusyId(row.id);
    try {
      await action();
      await load();
    } catch (error) {
      toast.error(errorText(error, fallback));
    } finally {
      setBusyId(null);
    }
  };

  const process = (row: RecurringRow) =>
    run(
      row,
      async () => {
        if (row.type === "EXPENSE") {
          await sendJson(`/api/recurring/${row.id}/record`, "POST");
          toast.success(`${row.title} dicatat sebagai biaya.`);
          return;
        }
        const invoice = await sendJson<{ id: string; number: string }>(`/api/recurring/${row.id}/draft`, "POST");
        toast.success(`Draf ${invoice.number} dibuat.`, {
          action: { label: "Periksa", onClick: () => router.push(`/invoices?invoiceId=${invoice.id}`) },
        });
      },
      "Belum berhasil. Periksa koneksi, lalu coba lagi.",
    );

  const toggle = (row: RecurringRow) =>
    run(
      row,
      async () => {
        const values = { ...row, active: !row.active, project: undefined, domain: undefined, id: undefined };
        await sendJson(`/api/recurring/${row.id}`, "PUT", values);
        toast.success(row.active ? "Jadwal dijeda." : "Jadwal aktif lagi.");
      },
      "Status jadwal belum berubah. Coba lagi.",
    );

  const remove = async () => {
    if (!toDelete) return;
    await run(
      toDelete,
      async () => {
        await sendJson(`/api/recurring/${toDelete.id}`, "DELETE");
        toast.success("Jadwal dihapus.");
        setToDelete(null);
      },
      "Jadwal gagal dihapus. Coba lagi.",
    );
  };

  const columns = (type: RecurringRow["type"]): Column<RecurringRow>[] => [
    {
      header: type === "INCOME" ? "Tagihan" : "Biaya",
      track: "minmax(0,1.5fr)",
      narrow: "title",
      cell: (row) => (
        <>
          <p className="font-semibold text-brand-text">{row.title}</p>
          <p className="text-brand-muted">
            {[row.project && `${row.project.client.name}, ${row.project.name}`, row.domain?.name, row.category].filter(Boolean).join(", ")}
          </p>
        </>
      ),
    },
    {
      header: "Berikutnya",
      track: "auto",
      narrow: "line",
      cell: (row) => (
        <span className="text-brand-text">
          {formatDate(row.nextDate)}
          <span className="ml-1.5 text-brand-muted @4xl:ml-0 @4xl:block">
            {row.active ? relativeDay(row.nextDate) : <Badge tone="neutral">Dijeda</Badge>}
          </span>
        </span>
      ),
    },
    {
      header: "Berulang",
      track: "auto",
      narrow: "line",
      cell: (row) => <span className="text-brand-text">{INTERVAL_LABEL[row.intervalMonths] ?? `Setiap ${row.intervalMonths} bulan`}</span>,
    },
    {
      header: "Nominal",
      track: "auto",
      narrow: "aside",
      align: "right",
      cell: (row) => (
        <span className="whitespace-nowrap font-semibold tabular-nums text-brand-text">{formatCurrency(row.amount, row.currency)}</span>
      ),
    },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (row) => (
        <RowActions>
          <Button size="sm" variant="outline" loading={busyId === row.id && !toDelete} onClick={() => process(row)}>
            {row.type === "INCOME" ? "Buat draf sekarang" : "Catat sudah dibayar"}
          </Button>
          <ActionMenu
            label={`Aksi lain untuk ${row.title}`}
            items={[
              { label: "Ubah jadwal", icon: Pencil, onSelect: () => setForm(row) },
              { label: row.active ? "Jeda" : "Aktifkan lagi", icon: row.active ? Pause : Play, onSelect: () => void toggle(row) },
              { label: "Hapus jadwal", icon: Trash2, tone: "danger", onSelect: () => setToDelete(row) },
            ]}
          />
        </RowActions>
      ),
    },
  ];

  const groups = [
    { type: "INCOME" as const, title: "Tagihan ke klien", hint: "Draf invoice dibuat otomatis pada tanggalnya." },
    { type: "EXPENSE" as const, title: "Biaya yang saya bayar", hint: "Catat setelah dibayar supaya masuk ke laporan keuangan." },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title="Tagihan rutin"
        subtitle="Pemeliharaan, hosting, domain, dan langganan yang berulang."
        actions={
          <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setForm({})}>
            <span>
              Tambah<span className="hidden @lg:inline"> jadwal</span>
            </span>
          </Button>
        }
      />
      <div className="mx-auto w-full max-w-7xl space-y-10 px-4 py-6 @lg:px-6">
        {rows === null && !failed && <LoadingState label="Memuat jadwal..." />}
        {failed && <ErrorState title="Jadwal gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />}
        {!failed && rows?.length === 0 && (
          <EmptyState
            title="Belum ada jadwal"
            description="Tambahkan tagihan pemeliharaan klien atau biaya langganan. Keduanya dipakai untuk perkiraan arus kas."
            action={<Button onClick={() => setForm({})}>Tambah jadwal</Button>}
          />
        )}
        {!failed &&
          groups.map((group) => {
            const items = rows?.filter((row) => row.type === group.type) ?? [];
            return items.length ? (
              <section key={group.type} aria-labelledby={group.type}>
                <h2 id={group.type} className="font-serif text-xl font-bold text-brand-text">{group.title}</h2>
                <p className="mb-3 text-sm text-brand-muted">{group.hint}</p>
                <DataTable label={group.title} columns={columns(group.type)} rows={items} rowKey={(row) => row.id} />
              </section>
            ) : null;
          })}
      </div>

      {form && <RecurringFormModal initial={form} onClose={() => setForm(null)} onSaved={load} />}
      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        title="Hapus jadwal?"
        description={`"${toDelete?.title}" berhenti berulang. Invoice dan transaksi yang sudah dibuat tetap ada.`}
        confirmText="Hapus jadwal"
        loading={busyId !== null}
      />
    </div>
  );
}
