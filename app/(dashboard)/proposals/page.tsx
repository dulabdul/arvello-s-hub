"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, FileDown, Pencil, Plus, Send, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Topbar } from "@/components/modules/Topbar";
import { ShareProposalModal, type SharedProposal } from "@/components/modules/ShareProposalModal";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/ActionMenu";
import { Badge } from "@/components/ui/Badge";
import { Button, LinkButton } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DataTable, RowActions, type Column } from "@/components/ui/DataTable";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { downloadProposalPdf } from "@/lib/client/pdf";
import { daysUntil, formatDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { readItems, readSections } from "@/lib/services/proposal/content";
import { PROPOSAL_STATUS_MAP, type ProposalStatus } from "@/types/status";

interface ProposalData {
  id: string;
  token: string;
  title: string;
  client: { name: string; company: string | null; phone: string | null } | null;
  prospectName: string | null;
  content: unknown;
  items: unknown;
  status: ProposalStatus;
  total: number;
  currency: string;
  createdAt: string;
  sentAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
}

const clientName = (proposal: ProposalData) => proposal.client?.name ?? proposal.prospectName ?? "Belum ada nama";
const isDecided = (proposal: ProposalData) => proposal.status === "ACCEPTED" || proposal.status === "REJECTED";
const isExpired = (proposal: ProposalData) => Boolean(proposal.expiresAt && new Date(proposal.expiresAt) <= new Date());
const isOpenLink = (proposal: ProposalData) =>
  proposal.status !== "DRAFT" && !proposal.revokedAt && !isExpired(proposal);

function linkState(proposal: ProposalData): string {
  if (proposal.status === "DRAFT") return "Belum dikirim";
  if (isDecided(proposal)) return "Sudah dijawab";
  if (proposal.revokedAt) return "Tautan ditarik";
  if (isExpired(proposal)) return "Tautan kedaluwarsa";
  if (!proposal.expiresAt) return "Tautan aktif";
  return daysUntil(proposal.expiresAt) <= 7
    ? `Berakhir ${daysUntil(proposal.expiresAt)} hari lagi`
    : `Aktif sampai ${formatDate(proposal.expiresAt)}`;
}

export default function ProposalsPage() {
  const [proposals, setProposals] = useState<ProposalData[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [shared, setShared] = useState<SharedProposal | null>(null);
  const [toDelete, setToDelete] = useState<ProposalData | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/proposals", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setProposals(await res.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const share = (proposal: ProposalData) =>
    setShared({
      id: proposal.id,
      token: proposal.token,
      title: proposal.title,
      clientName: clientName(proposal),
      phone: proposal.client?.phone,
      expiresAt: proposal.expiresAt,
    });

  const send = async (proposal: ProposalData) => {
    setBusyId(proposal.id);
    try {
      const res = await fetch(`/api/proposals/${proposal.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT" }),
      });
      const saved = await res.json().catch(() => null);
      if (!res.ok) throw new Error(saved?.error);
      await load();
      share({ ...proposal, ...saved });
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "Proposal belum terkirim. Coba lagi.");
    } finally {
      setBusyId(null);
    }
  };

  const download = async (proposal: ProposalData) => {
    try {
      await downloadProposalPdf({
        ...proposal,
        clientName: clientName(proposal),
        clientCompany: proposal.client?.company,
        sections: readSections(proposal.content),
        items: readItems(proposal.items),
        approvalUrl: isOpenLink(proposal) ? `${window.location.origin}/proposal/${proposal.token}` : undefined,
      });
    } catch {
      toast.error("PDF proposal gagal dibuat. Coba lagi.");
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusyId(toDelete.id);
    try {
      const res = await fetch(`/api/proposals/${toDelete.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error);
      toast.success(`Proposal "${toDelete.title}" dihapus.`);
      setToDelete(null);
      await load();
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "Proposal gagal dihapus. Coba lagi.");
    } finally {
      setBusyId(null);
    }
  };

  const menuItems = (proposal: ProposalData): ActionMenuItem[] => [
    { label: "Unduh PDF", icon: FileDown, onSelect: () => void download(proposal) },
    ...(isOpenLink(proposal)
      ? [{ label: "Lihat halaman klien", icon: ExternalLink, href: `/proposal/${proposal.token}`, newTab: true }]
      : []),
    ...(!isDecided(proposal) ? [{ label: "Ubah isi", icon: Pencil, href: `/proposals/${proposal.id}/edit` }] : []),
    ...(proposal.status !== "DRAFT" && !isDecided(proposal)
      ? [{ label: "Perbarui masa berlaku", icon: Copy, onSelect: () => void send(proposal) }]
      : []),
    { label: "Hapus proposal", icon: Trash2, tone: "danger", onSelect: () => setToDelete(proposal) },
  ];

  const columns: Column<ProposalData>[] = [
    {
      header: "Proposal",
      track: "minmax(0,1.6fr)",
      narrow: "title",
      cell: (proposal) => (
        <>
          <p className="font-semibold text-brand-text">{proposal.title}</p>
          <p className="text-brand-muted">{clientName(proposal)}</p>
        </>
      ),
    },
    {
      header: "Nilai",
      track: "auto",
      narrow: "aside",
      align: "right",
      cell: (proposal) => (
        <span className="whitespace-nowrap font-semibold tabular-nums text-brand-text">
          {formatCurrency(proposal.total, proposal.currency)}
        </span>
      ),
    },
    {
      header: "Status",
      track: "auto",
      narrow: "line",
      cell: (proposal) => (
        <Badge tone={PROPOSAL_STATUS_MAP[proposal.status].tone}>{PROPOSAL_STATUS_MAP[proposal.status].label}</Badge>
      ),
    },
    {
      header: "Tautan",
      track: "minmax(0,1fr)",
      narrow: "line",
      cell: (proposal) => <span className="text-brand-text">{linkState(proposal)}</span>,
    },
    {
      header: "Aksi",
      track: "auto",
      narrow: "actions",
      align: "right",
      cell: (proposal) => (
        <RowActions>
          {!isDecided(proposal) &&
            (isOpenLink(proposal) ? (
              <Button size="sm" variant="outline" icon={<Share2 className="h-4 w-4" />} onClick={() => share(proposal)}>
                Bagikan
              </Button>
            ) : (
              <Button
                size="sm"
                variant="outline"
                icon={<Send className="h-4 w-4" />}
                loading={busyId === proposal.id && !toDelete}
                onClick={() => send(proposal)}
              >
                {proposal.status === "DRAFT" ? "Kirim" : "Kirim ulang"}
              </Button>
            ))}
          <ActionMenu label={`Aksi lain untuk ${proposal.title}`} items={menuItems(proposal)} />
        </RowActions>
      ),
    },
  ];

  const createButton = (
    <LinkButton href="/proposals/new" size="sm" icon={<Plus className="h-4 w-4" />}>
      Buat proposal
    </LinkButton>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar title="Proposal" subtitle="Tulis penawaran, kirim tautannya, dan lihat jawaban klien." actions={createButton} />
      <div className="mx-auto w-full max-w-7xl px-4 py-6 @lg:px-6">
        {proposals === null && !failed && <LoadingState label="Memuat proposal..." />}
        {failed && (
          <ErrorState title="Daftar proposal gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />
        )}
        {!failed && proposals?.length === 0 && (
          <EmptyState
            title="Belum ada proposal"
            description="Proposal yang disetujui klien otomatis menjadi proyek dengan nilai yang sama."
            action={createButton}
          />
        )}
        {!failed && proposals && proposals.length > 0 && (
          <DataTable label="Daftar proposal" columns={columns} rows={proposals} rowKey={(proposal) => proposal.id} />
        )}
      </div>

      <ShareProposalModal proposal={shared} onClose={() => setShared(null)} onRevoked={load} />
      <ConfirmModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        title="Hapus proposal?"
        description={`"${toDelete?.title}" dan tautan kliennya akan hilang permanen.`}
        confirmText="Hapus proposal"
        loading={busyId !== null}
      />
    </div>
  );
}
