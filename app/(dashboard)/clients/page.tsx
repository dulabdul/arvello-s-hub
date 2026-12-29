"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileSignature, FolderPlus, MessageCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ClientFormModal } from "@/components/modules/ClientFormModal";
import { DataExportMenu } from "@/components/modules/DataExportMenu";
import { Topbar } from "@/components/modules/Topbar";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Button, buttonClass } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/Input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { errorText, sendJson } from "@/lib/client/api";
import { fetchJsonCached, getCached, invalidateCache } from "@/lib/client/queryCache";
import type { ClientData } from "@/lib/db/store";
import { whatsappNumber, whatsappUrl } from "@/lib/whatsapp";

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientData[] | null>(() => getCached<ClientData[]>("/api/clients") ?? null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<{ client?: ClientData } | null>(null);
  const [toDelete, setToDelete] = useState<ClientData | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setClients(await fetchJsonCached<ClientData[]>("/api/clients", true));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await sendJson(`/api/clients/${toDelete.id}`, "DELETE");
      invalidateCache("/api/");
      toast.success(`${toDelete.name} dihapus.`);
      setToDelete(null);
      await load();
    } catch (error) {
      toast.error(errorText(error, "Klien gagal dihapus. Periksa koneksi, lalu coba lagi."));
    } finally {
      setDeleting(false);
    }
  };

  const query = search.trim().toLowerCase();
  const visible = clients?.filter((client) =>
    [client.name, client.company, client.email, client.phone, client.leadSource].some((value) => value?.toLowerCase().includes(query)),
  );

  const columns: Column<ClientData>[] = [
    {
      header: "Klien",
      track: "minmax(0,1.2fr)",
      narrow: "title",
      cell: (client) => (
        <>
          <Link
            href={`/clients/${client.id}`}
            className="font-semibold text-brand-text underline-offset-4 hover:text-brand-primary hover:underline"
          >
            {client.name}
          </Link>
          {client.company && <p className="text-brand-muted">{client.company}</p>}
        </>
      ),
    },
    {
      header: "Kontak",
      track: "minmax(0,1.2fr)",
      narrow: "line",
      cell: (client) => (
        <span className="text-brand-text @4xl:block">
          {[client.phone, client.email].filter(Boolean).join(", ") || <span className="text-brand-muted">Belum diisi</span>}
        </span>
      ),
    },
    {
      header: "Kenal dari",
      track: "minmax(0,0.7fr)",
      narrow: "line",
      cell: (client) => <span className="text-brand-text">{client.leadSource || <span className="text-brand-muted">Belum diisi</span>}</span>,
    },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (client) => (
        <RowActions>
          {whatsappNumber(client.phone) && (
            <a
              href={whatsappUrl(client.phone, "")}
              target="_blank"
              rel="noreferrer"
              className={buttonClass({ variant: "outline", size: "sm" })}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              WhatsApp
            </a>
          )}
          <ActionMenu
            label={`Aksi lain untuk ${client.name}`}
            items={[
              { label: "Buat proyek", icon: FolderPlus, href: `/projects?action=new&clientId=${client.id}` },
              { label: "Buat proposal", icon: FileSignature, href: `/proposals/new?clientId=${client.id}` },
              { label: "Ubah klien", icon: Pencil, onSelect: () => setForm({ client }) },
              { label: "Hapus klien", icon: Trash2, tone: "danger", onSelect: () => setToDelete(client) },
            ]}
          />
        </RowActions>
      ),
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title="Klien"
        subtitle="Kontak, proyek, dan tagihan tiap klien."
        actions={
          <>
            <DataExportMenu entity="clients" />
            <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setForm({})}>
              Klien baru
            </Button>
          </>
        }
      />
      <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 @lg:px-6">
        {clients === null && !failed && <LoadingState label="Memuat klien..." />}
        {failed && <ErrorState title="Daftar klien gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />}
        {!failed && clients?.length === 0 && (
          <EmptyState
            title="Belum ada klien"
            description="Tambahkan klien pertama. Proposal yang disetujui juga otomatis membuat klien baru."
            action={<Button onClick={() => setForm({})}>Tambah klien</Button>}
          />
        )}
        {!failed && clients && clients.length > 0 && visible && (
          <>
            <Input
              label="Cari klien"
              type="search"
              className="@xl:max-w-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {visible.length > 0 ? (
              <DataTable label="Daftar klien" columns={columns} rows={visible} rowKey={(client) => client.id} />
            ) : (
              <EmptyState
                title={`Tidak ada klien yang cocok dengan "${search}"`}
                description="Pencarian mencakup nama, perusahaan, nomor, email, dan sumber kenal."
                action={
                  <Button variant="outline" onClick={() => setSearch("")}>
                    Hapus pencarian
                  </Button>
                }
              />
            )}
          </>
        )}
      </div>

      {form && <ClientFormModal client={form.client} onClose={() => setForm(null)} onSaved={load} />}
      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        title={`Hapus ${toDelete?.name}?`}
        description="Data kontak hilang permanen. Klien yang punya proyek atau invoice tidak bisa dihapus."
        confirmText="Hapus klien"
        loading={deleting}
      />
    </div>
  );
}
