"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DataExportMenu } from "@/components/modules/DataExportMenu";
import { ProjectFormModal } from "@/components/modules/ProjectFormModal";
import { Topbar } from "@/components/modules/Topbar";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { FilterTabs } from "@/components/ui/FilterTabs";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { errorText, sendJson } from "@/lib/client/api";
import { fetchJsonCached, getCached, invalidateCache } from "@/lib/client/queryCache";
import { daysUntil, formatDate, relativeDay } from "@/lib/dates";
import type { ProjectData } from "@/lib/db/store";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { PROJECT_STATUS_MAP, type ProjectStatus } from "@/types/status";

const BOARD: ProjectStatus[] = ["LEAD", "NEGOTIATION", "IN_PROGRESS", "REVIEW", "COMPLETED"];
const COMPLETED_ON_BOARD = 5;
const STATUS_OPTIONS = Object.entries(PROJECT_STATUS_MAP).map(([value, { label }]) => ({ value, label }));

const isActive = (project: ProjectData) => project.status !== "COMPLETED" && project.status !== "CANCELLED";

function Deadline({ project }: { project: ProjectData }) {
  if (!project.deadline) return <span className="text-brand-muted">Tenggat belum diatur</span>;
  const late = isActive(project) && daysUntil(project.deadline) < 0;
  return (
    <span className={late ? "text-brand-danger" : "text-brand-muted"}>
      {formatDate(project.deadline)}
      {isActive(project) && ` (${relativeDay(project.deadline)})`}
    </span>
  );
}

function ProjectsContent() {
  const router = useRouter();
  const params = useSearchParams();
  const clientFilter = params.get("action") ? null : params.get("clientId");
  const [projects, setProjects] = useState<ProjectData[] | null>(() => getCached<ProjectData[]>("/api/projects") ?? null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<"board" | "table">("board");
  const [status, setStatus] = useState<ProjectStatus | "ALL">("ALL");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<{ project?: ProjectData; clientId?: string } | null>(() =>
    params.get("action") === "new" ? { clientId: params.get("clientId") ?? undefined } : null,
  );
  const [toDelete, setToDelete] = useState<ProjectData | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<ProjectStatus | null>(null);

  const load = useCallback(async () => {
    try {
      setProjects(await fetchJsonCached<ProjectData[]>("/api/projects", true));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const closeForm = () => {
    setForm(null);
    if (params.get("action")) router.replace("/projects", { scroll: false });
  };

  const move = async (project: ProjectData, next: ProjectStatus) => {
    if (project.status === next) return;
    const apply = (value: ProjectStatus) =>
      setProjects((current) => current?.map((item) => (item.id === project.id ? { ...item, status: value } : item)) ?? null);
    apply(next);
    try {
      await sendJson(`/api/projects/${project.id}`, "PUT", { status: next });
      invalidateCache("/api/projects");
      toast.success(`${project.name} dipindah ke ${PROJECT_STATUS_MAP[next].label}.`);
    } catch (error) {
      apply(project.status);
      toast.error(errorText(error, "Status belum berubah. Periksa koneksi, lalu coba lagi."));
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await sendJson(`/api/projects/${toDelete.id}`, "DELETE");
      invalidateCache("/api/");
      toast.success(`${toDelete.name} dihapus.`);
      setToDelete(null);
      await load();
    } catch (error) {
      toast.error(errorText(error, "Proyek gagal dihapus. Periksa koneksi, lalu coba lagi."));
    } finally {
      setDeleting(false);
    }
  };

  const menuItems = (project: ProjectData): ActionMenuItem[] => [
    { label: "Ubah proyek", icon: Pencil, onSelect: () => setForm({ project }) },
    { label: "Buat invoice", icon: Receipt, href: `/invoices?projectId=${project.id}&clientId=${project.clientId}` },
    { label: "Hapus proyek", icon: Trash2, tone: "danger", onSelect: () => setToDelete(project) },
  ];

  const statusSelect = (project: ProjectData) => (
    <Select
      aria-label={`Status ${project.name}`}
      controlSize="sm"
      value={project.status}
      onChange={(e) => void move(project, e.target.value as ProjectStatus)}
      options={STATUS_OPTIONS}
    />
  );

  const nameLink = (project: ProjectData) => (
    <Link
      href={`/projects/${project.id}`}
      className="break-words font-semibold text-brand-text underline-offset-4 hover:text-brand-primary hover:underline"
    >
      {project.name}
    </Link>
  );

  const query = search.trim().toLowerCase();
  const visible = (projects ?? []).filter(
    (project) =>
      (!clientFilter || project.clientId === clientFilter) &&
      [project.name, project.clientName, project.clientCompany].some((value) => value?.toLowerCase().includes(query)),
  );
  const rows = status === "ALL" ? visible : visible.filter((project) => project.status === status);

  const columns: Column<ProjectData>[] = [
    {
      header: "Proyek",
      track: "minmax(0,1.5fr)",
      narrow: "title",
      cell: (project) => (
        <>
          {nameLink(project)}
          <p className="text-brand-muted">{project.clientCompany || project.clientName}</p>
        </>
      ),
    },
    {
      header: "Nilai",
      track: "auto",
      narrow: "aside",
      align: "right",
      cell: (project) => (
        <div className="whitespace-nowrap tabular-nums">
          <p className="font-semibold text-brand-text">{formatCurrency(project.value, project.currency)}</p>
          {(project.unbilledAmount ?? 0) > 0 && (project.billedAmount ?? 0) > 0 && (
            <p className="text-brand-muted">Belum ditagih {formatCurrency(project.unbilledAmount ?? 0, project.currency)}</p>
          )}
        </div>
      ),
    },
    { header: "Tenggat", track: "minmax(0,1fr)", narrow: "line", cell: (project) => <Deadline project={project} /> },
    { header: "Status", track: "9.5rem", narrow: "actions", cell: statusSelect },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (project) => (
        <RowActions>
          <ActionMenu label={`Aksi untuk ${project.name}`} items={menuItems(project)} />
        </RowActions>
      ),
    },
  ];

  const cancelled = visible.filter((project) => project.status === "CANCELLED").length;

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title="Proyek"
        subtitle="Dari calon klien sampai selesai."
        actions={
          <>
            <DataExportMenu entity="projects" />
            <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setForm({})}>
              Proyek baru
            </Button>
          </>
        }
      />
      <div className="mx-auto w-full max-w-[96rem] space-y-5 px-4 py-6 @lg:px-6">
        {projects === null && !failed && <LoadingState label="Memuat proyek..." />}
        {failed && <ErrorState title="Daftar proyek gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />}
        {!failed && projects?.length === 0 && (
          <EmptyState
            title="Belum ada proyek"
            description="Buat proyek dari sini, atau kirim proposal. Proposal yang disetujui klien otomatis menjadi proyek."
            action={<Button onClick={() => setForm({})}>Buat proyek</Button>}
          />
        )}
        {!failed && projects && projects.length > 0 && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="min-w-0 flex-1 basis-56 @2xl:max-w-sm">
                <Input label="Cari proyek" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              {view === "table" && (
                <Select
                  label="Status"
                  wrapperClassName="basis-40"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus | "ALL")}
                  options={[{ value: "ALL", label: "Semua status" }, ...STATUS_OPTIONS]}
                />
              )}
              <div className="@2xl:ml-auto">
                <FilterTabs
                  label="Tampilan"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: "board", label: "Papan" },
                    { value: "table", label: "Tabel" },
                  ]}
                />
              </div>
            </div>
            {clientFilter && (
              <p className="text-sm text-brand-muted">
                Hanya proyek {visible[0]?.clientName ?? "klien ini"}.{" "}
                <Link href="/projects" className="text-brand-primary underline underline-offset-4">
                  Tampilkan semua proyek
                </Link>
              </p>
            )}

            {visible.length === 0 || (view === "table" && rows.length === 0) ? (
              <EmptyState
                title="Tidak ada proyek yang cocok"
                description="Ubah kata kunci atau status yang dipilih."
                action={
                  <Button
                    variant="outline"
                    onClick={() => {
                      setSearch("");
                      setStatus("ALL");
                    }}
                  >
                    Hapus saringan
                  </Button>
                }
              />
            ) : view === "table" ? (
              <DataTable label="Daftar proyek" columns={columns} rows={rows} rowKey={(project) => project.id} />
            ) : (
              <>
                <div className="grid items-start gap-x-4 gap-y-8 @2xl:grid-cols-2 @4xl:grid-cols-3 @7xl:grid-cols-5">
                  {BOARD.map((column) => {
                    const items = visible.filter((project) => project.status === column);
                    const shown = column === "COMPLETED" ? items.slice(0, COMPLETED_ON_BOARD) : items;
                    return (
                      <section
                        key={column}
                        aria-labelledby={`kolom-${column}`}
                        onDragOver={(event) => {
                          if (!draggedId) return;
                          event.preventDefault();
                          setDropTarget(column);
                        }}
                        onDragLeave={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null);
                        }}
                        onDrop={() => {
                          const project = projects.find((item) => item.id === draggedId);
                          setDropTarget(null);
                          if (project) void move(project, column);
                        }}
                        className={`min-w-0 rounded-xl border p-2 transition-colors ${
                          dropTarget === column ? "border-brand-primary bg-brand-primary/5" : "border-transparent bg-brand-text/[0.03]"
                        }`}
                      >
                        <h2 id={`kolom-${column}`} className="flex justify-between px-2 py-1.5 text-sm font-semibold text-brand-text">
                          {PROJECT_STATUS_MAP[column].label}
                          <span className="tabular-nums text-brand-muted">{items.length}</span>
                        </h2>
                        <ul className="space-y-2">
                          {shown.map((project) => (
                            <li
                              key={project.id}
                              draggable
                              onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = "move";
                                setDraggedId(project.id);
                              }}
                              onDragEnd={() => setDraggedId(null)}
                              className={`rounded-lg border border-brand-border bg-brand-surface p-3 text-sm ${
                                draggedId === project.id ? "opacity-50" : ""
                              }`}
                            >
                              <div className="flex items-start justify-between gap-1">
                                <div className="min-w-0 pt-1.5 md:pt-1">
                                  {nameLink(project)}
                                  <p className="break-words text-brand-muted">{project.clientCompany || project.clientName}</p>
                                </div>
                                <ActionMenu label={`Aksi untuk ${project.name}`} items={menuItems(project)} />
                              </div>
                              <p className="mt-2 font-semibold tabular-nums text-brand-text">{formatCurrency(project.value, project.currency)}</p>
                              <p className="mb-3">
                                <Deadline project={project} />
                              </p>
                              {statusSelect(project)}
                            </li>
                          ))}
                        </ul>
                        {items.length === 0 && <p className="px-2 pb-3 text-sm text-brand-muted">Kosong</p>}
                        {items.length > shown.length && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="mt-2 w-full"
                            onClick={() => {
                              setStatus("COMPLETED");
                              setView("table");
                            }}
                          >
                            Lihat {items.length - shown.length} lainnya
                          </Button>
                        )}
                      </section>
                    );
                  })}
                </div>
                {cancelled > 0 && (
                  <p className="text-sm text-brand-muted">{cancelled} proyek dibatalkan. Buka tampilan Tabel untuk melihatnya.</p>
                )}
              </>
            )}
          </>
        )}
      </div>

      {form && <ProjectFormModal project={form.project} clientId={form.clientId} onClose={closeForm} onSaved={load} />}
      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        title={`Hapus ${toDelete?.name}?`}
        description="Tugas, catatan jam, dan catatan proyek ikut terhapus permanen. Proyek yang punya invoice tidak bisa dihapus."
        confirmText="Hapus proyek"
        loading={deleting}
      />
    </div>
  );
}

export default function ProjectsPage() {
  return (
    <Suspense fallback={<LoadingState label="Memuat proyek..." />}>
      <ProjectsContent />
    </Suspense>
  );
}
