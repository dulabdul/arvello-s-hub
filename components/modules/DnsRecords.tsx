"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { errorText, sendJson } from "@/lib/client/api";

interface DnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied: boolean;
}

const TARGET_LABEL: Record<string, string> = {
  A: "Alamat IPv4 tujuan",
  CNAME: "Domain tujuan",
  TXT: "Isi teks",
  MX: "Server email",
};
const AUTO_TTL = 1;
const BLANK = { type: "A", name: "", content: "", proxied: true };

export function DnsRecords({ domainId, domainName }: { domainId: string; domainName: string }) {
  const url = `/api/domains/${domainId}/dns`;
  const [records, setRecords] = useState<DnsRecord[] | null>(null);
  const [failure, setFailure] = useState("");
  const [values, setValues] = useState(BLANK);
  const [toDelete, setToDelete] = useState<DnsRecord | null>(null);
  const [busy, setBusy] = useState<"add" | "delete" | null>(null);
  const set = (patch: Partial<typeof BLANK>) => setValues((current) => ({ ...current, ...patch }));
  const proxyable = values.type === "A" || values.type === "CNAME";

  const load = useCallback(async () => {
    try {
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data)) {
        setFailure(data?.error ?? "Cloudflare tidak memberi jawaban. Coba lagi.");
        return;
      }
      setRecords(data);
      setFailure("");
    } catch {
      setFailure("Periksa koneksi internet, lalu coba lagi.");
    }
  }, [url]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy("add");
    try {
      await sendJson(url, "POST", { ...values, proxied: proxyable && values.proxied, ttl: AUTO_TTL });
      toast.success("Data DNS ditambahkan.");
      setValues(BLANK);
      await load();
    } catch (error) {
      toast.error(errorText(error, "Data DNS belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusy("delete");
    try {
      await sendJson(`${url}?recordId=${encodeURIComponent(toDelete.id)}`, "DELETE");
      toast.success("Data DNS dihapus.");
      setToDelete(null);
      await load();
    } catch (error) {
      toast.error(errorText(error, "Data DNS gagal dihapus. Coba lagi."));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<DnsRecord>[] = [
    {
      header: "Nama",
      track: "minmax(0,1fr)",
      narrow: "title",
      cell: (record) => <span className="break-all font-semibold text-brand-text">{record.name}</span>,
    },
    { header: "Jenis", track: "auto", narrow: "aside", cell: (record) => <span className="font-semibold text-brand-text">{record.type}</span> },
    {
      header: "Tujuan",
      track: "minmax(0,1.5fr)",
      narrow: "line",
      cell: (record) => <span className="break-all text-brand-text">{record.content}</span>,
    },
    {
      header: "Lewat Cloudflare",
      track: "auto",
      narrow: "line",
      cell: (record) => <span className="text-brand-text">{record.proxied ? "Ya" : "Tidak"}</span>,
    },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (record) => (
        <RowActions>
          <IconButton label={`Hapus ${record.type} ${record.name}`} tone="danger" onClick={() => setToDelete(record)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </RowActions>
      ),
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 @lg:px-6">
      <section aria-labelledby="tambah-dns">
        <h2 id="tambah-dns" className="mb-3 font-serif text-xl font-bold text-brand-text">Tambah data DNS</h2>
        <form onSubmit={add} className="grid items-start gap-3 @xl:grid-cols-2 @4xl:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1.5fr)]">
          <Select
            label="Jenis"
            value={values.type}
            onChange={(e) => set({ type: e.target.value })}
            options={Object.keys(TARGET_LABEL).map((value) => ({ value, label: value }))}
          />
          <Input
            label="Nama"
            hint={`Pakai @ untuk ${domainName}`}
            required
            autoCapitalize="none"
            value={values.name}
            onChange={(e) => set({ name: e.target.value })}
          />
          <Input
            label={TARGET_LABEL[values.type]}
            required
            autoCapitalize="none"
            value={values.content}
            onChange={(e) => set({ content: e.target.value })}
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 @xl:col-span-full">
            {proxyable && (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-brand-text">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-brand-primary"
                  checked={values.proxied}
                  onChange={(e) => set({ proxied: e.target.checked })}
                />
                Lewatkan lalu lintas melalui Cloudflare
              </label>
            )}
            <Button type="submit" loading={busy === "add"}>
              Tambah data DNS
            </Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="daftar-dns">
        <h2 id="daftar-dns" className="mb-3 font-serif text-xl font-bold text-brand-text">Data DNS saat ini</h2>
        {failure ? (
          <ErrorState title="Data DNS gagal dimuat" description={failure} onRetry={load} />
        ) : records === null ? (
          <LoadingState label="Mengambil data dari Cloudflare..." />
        ) : records.length === 0 ? (
          <EmptyState title="Belum ada data DNS" description="Tambahkan A atau CNAME supaya domain mengarah ke situs Anda." />
        ) : (
          <DataTable label="Data DNS" columns={columns} rows={records} rowKey={(record) => record.id} />
        )}
      </section>

      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        title={`Hapus ${toDelete?.type} ${toDelete?.name}?`}
        description="Perubahan langsung berlaku di Cloudflare. Layanan yang memakai data ini bisa berhenti bekerja."
        confirmText="Hapus data DNS"
        loading={busy === "delete"}
      />
    </div>
  );
}
