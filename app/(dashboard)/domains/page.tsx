"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronLeft, ChevronRight, CloudDownload, Pencil, Plus, ScanSearch, Settings2, Tags, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DomainFormModal, type EditableDomain } from "@/components/modules/DomainFormModal";
import { RecurringFormModal, type RecurringValues } from "@/components/modules/RecurringFormModal";
import { RegistrarManagerModal } from "@/components/modules/RegistrarManagerModal";
import { Topbar } from "@/components/modules/Topbar";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Badge } from "@/components/ui/Badge";
import { Button, IconButton, LinkButton } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { errorText, sendJson } from "@/lib/client/api";
import { DEFAULT_REGISTRARS, type RegistrarItem } from "@/lib/constants/registrars";
import { addDays, daysUntil, formatDate, relativeDay, wibDate } from "@/lib/dates";
import type { StatusMeta } from "@/types/status";

type DomainStatus = "PENDING" | "ACTIVE" | "FAILED" | "MOVED";

interface DomainData extends EditableDomain {
  status: DomainStatus;
  project: { id: string; name: string; client: { name: string; company: string | null } } | null;
  recurring: { id: string } | null;
}

const DOMAIN_STATUS: Record<DomainStatus, StatusMeta> = {
  ACTIVE: { label: "Aktif", tone: "success" },
  PENDING: { label: "Menunggu nameserver", tone: "warning" },
  MOVED: { label: "Pindah dari Cloudflare", tone: "neutral" },
  FAILED: { label: "Gagal", tone: "danger" },
};

const PAGE_SIZE = 20;
const EXPIRING_DAYS = 45;
const RENEWAL_LEAD_DAYS = 30;
const UNASSIGNED = "__none";
const INITIAL = { search: "", status: "ALL", registrar: "ALL", sort: "expiry", page: 1 };

export default function DomainsPage() {
  const [domains, setDomains] = useState<DomainData[] | null>(null);
  const [registrars, setRegistrars] = useState<RegistrarItem[]>(DEFAULT_REGISTRARS);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState(INITIAL);
  const [form, setForm] = useState<{ domain?: DomainData } | null>(null);
  const [renewal, setRenewal] = useState<Partial<RecurringValues> | null>(null);
  const [managingRegistrars, setManagingRegistrars] = useState(false);
  const [scanningAll, setScanningAll] = useState(false);
  const [toDelete, setToDelete] = useState<DomainData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const filterBy = (patch: Partial<typeof INITIAL>) => setView((current) => ({ ...current, page: 1, ...patch }));

  const load = useCallback(async () => {
    try {
      const [domainRes, registrarRes] = await Promise.all([
        fetch("/api/domains", { cache: "no-store" }),
        fetch("/api/domains/registrars", { cache: "no-store" }),
      ]);
      if (!domainRes.ok) throw new Error();
      setDomains(await domainRes.json());
      if (registrarRes.ok) setRegistrars((await registrarRes.json()).registrars);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (id: string, action: () => Promise<void>, fallback: string) => {
    setBusy(id);
    try {
      await action();
      await load();
    } catch (error) {
      toast.error(errorText(error, fallback));
    } finally {
      setBusy(null);
    }
  };

  const sync = () =>
    run(
      "sync",
      async () => {
        const { message } = await sendJson<{ message: string }>("/api/domains/sync", "POST");
        toast.success(message);
      },
      "Cloudflare tidak bisa dihubungi. Coba lagi.",
    );

  const scan = (domain: DomainData) =>
    run(
      domain.id,
      async () => {
        const { whois } = await sendJson<{ whois?: { matchedRegistrar?: string | null; expiresAt?: string | null } }>(
          "/api/domains/whois",
          "POST",
          { domainId: domain.id },
        );
        toast.success(
          whois?.expiresAt
            ? `${domain.name} berakhir ${formatDate(whois.expiresAt)}.`
            : `WHOIS tidak memberi tanggal berakhir untuk ${domain.name}.`,
        );
      },
      "WHOIS tidak bisa dihubungi. Coba lagi.",
    );

  const scanAll = () =>
    run(
      "scan-all",
      async () => {
        const { message } = await sendJson<{ message?: string }>("/api/domains/whois", "POST", { batchAll: true });
        toast.success(message ?? "Data WHOIS diperbarui.");
        setScanningAll(false);
      },
      "WHOIS tidak bisa dihubungi. Coba lagi.",
    );

  const remove = () =>
    toDelete &&
    run(
      toDelete.id,
      async () => {
        await sendJson(`/api/domains/${toDelete.id}`, "DELETE");
        toast.success(`${toDelete.name} dihapus.`);
        setToDelete(null);
      },
      "Domain gagal dihapus. Coba lagi.",
    );

  const planRenewal = (domain: DomainData) => {
    const reminder = domain.expiresAt ? addDays(wibDate(domain.expiresAt), -RENEWAL_LEAD_DAYS) : wibDate();
    setRenewal({
      type: domain.projectId ? "INCOME" : "EXPENSE",
      title: `Perpanjangan domain ${domain.name}`,
      projectId: domain.projectId ?? null,
      domainId: domain.id,
      category: "Domain",
      intervalMonths: 12,
      nextDate: reminder < wibDate() ? wibDate() : reminder,
    });
  };

  const matches = useMemo(() => {
    const query = view.search.trim().toLowerCase();
    const byExpiry = (a: DomainData, b: DomainData) => (a.expiresAt ?? "9999").localeCompare(b.expiresAt ?? "9999");
    return (domains ?? [])
      .filter(
        (domain) =>
          domain.name.includes(query) &&
          (view.status === "ALL" || domain.status === view.status) &&
          (view.registrar === "ALL" || (view.registrar === UNASSIGNED ? !domain.registrar : domain.registrar === view.registrar)),
      )
      .sort(view.sort === "name" ? (a, b) => a.name.localeCompare(b.name) : byExpiry);
  }, [domains, view]);

  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(view.page, pages);
  const expiring = (domains ?? []).filter((domain) => domain.expiresAt && daysUntil(domain.expiresAt) <= EXPIRING_DAYS).length;

  const columns: Column<DomainData>[] = [
    {
      header: "Domain",
      track: "minmax(0,1.4fr)",
      narrow: "title",
      cell: (domain) => (
        <>
          <Link
            href={`/domains/${domain.id}`}
            className="break-all font-semibold text-brand-text underline-offset-4 hover:text-brand-primary hover:underline"
          >
            {domain.name}
          </Link>
          {domain.project && <p className="text-brand-muted">{domain.project.name}</p>}
        </>
      ),
    },
    {
      header: "Berakhir",
      track: "auto",
      narrow: "line",
      cell: (domain) => {
        if (!domain.expiresAt) return <span className="text-brand-muted">Belum diisi</span>;
        const soon = daysUntil(domain.expiresAt) <= EXPIRING_DAYS;
        return (
          <span className="tabular-nums text-brand-text">
            {formatDate(domain.expiresAt)}
            <span className={`ml-1.5 @4xl:ml-0 @4xl:block ${soon ? "text-brand-danger" : "text-brand-muted"}`}>
              {relativeDay(domain.expiresAt)}
            </span>
          </span>
        );
      },
    },
    {
      header: "Registrar",
      track: "minmax(0,0.8fr)",
      narrow: "line",
      cell: (domain) =>
        domain.registrar ? (
          <span className="inline-flex items-center gap-2 text-brand-text">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: registrars.find((item) => item.name === domain.registrar)?.color ?? "var(--color-text-secondary)" }}
            />
            {domain.registrar}
          </span>
        ) : (
          <span className="text-brand-muted">Belum diisi</span>
        ),
    },
    {
      header: "Cloudflare",
      track: "auto",
      narrow: "line",
      cell: (domain) => <Badge tone={DOMAIN_STATUS[domain.status].tone}>{DOMAIN_STATUS[domain.status].label}</Badge>,
    },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (domain) => (
        <RowActions>
          <LinkButton href={`/domains/${domain.id}`} size="sm" variant="outline">
            Atur DNS
          </LinkButton>
          <ActionMenu
            label={`Aksi lain untuk ${domain.name}`}
            items={[
              { label: "Ubah domain", icon: Pencil, onSelect: () => setForm({ domain }) },
              { label: "Perbarui dari WHOIS", icon: ScanSearch, onSelect: () => void scan(domain) },
              domain.recurring
                ? { label: "Lihat jadwal perpanjangan", icon: CalendarClock, href: "/recurring" }
                : { label: "Jadwalkan perpanjangan", icon: CalendarClock, onSelect: () => planRenewal(domain) },
              { label: "Hapus domain", icon: Trash2, tone: "danger" as const, onSelect: () => setToDelete(domain) },
            ]}
          />
        </RowActions>
      ),
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title="Domain"
        subtitle="Masa berlaku, registrar, dan DNS di Cloudflare."
        actions={
          <>
            <ActionMenu
              icon={Settings2}
              label="Alat domain"
              items={[
                { label: "Ambil dari Cloudflare", icon: CloudDownload, onSelect: () => void sync() },
                { label: "Perbarui semua dari WHOIS", icon: ScanSearch, onSelect: () => setScanningAll(true) },
                { label: "Kelola registrar", icon: Tags, onSelect: () => setManagingRegistrars(true) },
              ]}
            />
            <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setForm({})}>
              <span>
                Tambah<span className="hidden @lg:inline"> domain</span>
              </span>
            </Button>
          </>
        }
      />
      <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 @lg:px-6">
        {domains === null && !failed && <LoadingState label="Memuat domain..." />}
        {failed && <ErrorState title="Daftar domain gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />}
        {!failed && domains?.length === 0 && (
          <EmptyState
            title="Belum ada domain"
            description="Ambil domain yang sudah ada di akun Cloudflare, atau tambahkan satu per satu."
            action={
              <Button loading={busy === "sync"} onClick={sync}>
                Ambil dari Cloudflare
              </Button>
            }
          />
        )}
        {!failed && domains && domains.length > 0 && (
          <>
            {expiring > 0 && (
              <p className="text-brand-text">
                <strong className="text-brand-danger">{expiring} domain</strong> berakhir dalam {EXPIRING_DAYS} hari atau sudah lewat.
              </p>
            )}
            {(busy === "sync" || busy === "scan-all") && (
              <p role="status" className="text-sm text-brand-muted">
                {busy === "sync" ? "Mengambil domain dari Cloudflare..." : "Memeriksa WHOIS semua domain..."}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3 @4xl:grid-cols-[minmax(0,1fr)_11rem_12rem_11rem]">
              <div className="col-span-2 @4xl:col-span-1">
                <Input label="Cari domain" type="search" value={view.search} onChange={(e) => filterBy({ search: e.target.value })} />
              </div>
              <Select
                label="Registrar"
                value={view.registrar}
                onChange={(e) => filterBy({ registrar: e.target.value })}
                options={[
                  { value: "ALL", label: "Semua" },
                  ...registrars.map((item) => ({ value: item.name, label: item.name })),
                  { value: UNASSIGNED, label: "Belum diisi" },
                ]}
              />
              <Select
                label="Cloudflare"
                value={view.status}
                onChange={(e) => filterBy({ status: e.target.value })}
                options={[
                  { value: "ALL", label: "Semua" },
                  ...Object.entries(DOMAIN_STATUS).map(([value, { label }]) => ({ value, label })),
                ]}
              />
              <Select
                label="Urutkan"
                wrapperClassName="col-span-2 @md:col-span-1"
                value={view.sort}
                onChange={(e) => filterBy({ sort: e.target.value })}
                options={[
                  { value: "expiry", label: "Tanggal berakhir" },
                  { value: "name", label: "Nama" },
                ]}
              />
            </div>
            {matches.length > 0 ? (
              <DataTable
                label="Daftar domain"
                columns={columns}
                rows={matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
                rowKey={(domain) => domain.id}
              />
            ) : (
              <EmptyState
                title="Tidak ada domain yang cocok"
                description="Ubah kata kunci atau saringannya."
                action={
                  <Button variant="outline" onClick={() => setView(INITIAL)}>
                    Hapus saringan
                  </Button>
                }
              />
            )}
            {pages > 1 && (
              <nav aria-label="Halaman domain" className="flex items-center justify-between text-sm text-brand-muted">
                <p aria-live="polite">
                  {(page - 1) * PAGE_SIZE + 1} sampai {Math.min(page * PAGE_SIZE, matches.length)} dari {matches.length} domain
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
          </>
        )}
      </div>

      {form && <DomainFormModal domain={form.domain} registrars={registrars} onClose={() => setForm(null)} onSaved={load} />}
      {renewal && <RecurringFormModal initial={renewal} onClose={() => setRenewal(null)} onSaved={load} />}
      {managingRegistrars && (
        <RegistrarManagerModal registrars={registrars} onChange={setRegistrars} onClose={() => setManagingRegistrars(false)} />
      )}
      <ConfirmModal
        isOpen={scanningAll}
        onClose={() => setScanningAll(false)}
        onConfirm={scanAll}
        title="Perbarui semua domain dari WHOIS?"
        description="Registrar dan tanggal berakhir yang Anda isi sendiri akan diganti dengan data WHOIS yang ditemukan."
        confirmText="Perbarui semua"
        variant="primary"
        loading={busy === "scan-all"}
      />
      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={() => void remove()}
        title={`Hapus ${toDelete?.name}?`}
        description="Zona Cloudflare dan semua DNS-nya ikut terhapus. Situs dan email di domain ini akan berhenti bekerja."
        confirmText="Hapus domain"
        loading={busy !== null}
      />
    </div>
  );
}
