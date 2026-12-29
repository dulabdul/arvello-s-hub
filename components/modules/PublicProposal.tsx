"use client";

import { useCallback, useEffect, useState } from "react";
import { FileDown, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "@/components/ui/BrandMark";
import { Button, buttonClass } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { ErrorState, LoadingState } from "@/components/ui/States";
import type { BusinessProfile } from "@/lib/business";
import { downloadProposalPdf } from "@/lib/client/pdf";
import { formatDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { readItems, readSections } from "@/lib/services/proposal/content";
import { whatsappUrl } from "@/lib/whatsapp";

interface ProposalView {
  title: string;
  content: unknown;
  items: unknown;
  status: "SENT" | "VIEWED" | "ACCEPTED" | "REJECTED";
  total: number;
  currency: string;
  prospectName: string | null;
  sentAt: string | null;
  expiresAt: string | null;
  client: { name: string; company: string | null } | null;
}

type Failure = "expired" | "missing" | "network";

const FAILURE_COPY: Record<Failure, { title: string; description: string }> = {
  expired: {
    title: "Masa berlaku proposal sudah habis",
    description: "Minta tautan baru ke Arvello Creative lewat kontak di bawah.",
  },
  missing: {
    title: "Proposal tidak ditemukan",
    description: "Tautannya mungkin salah atau sudah ditarik. Minta tautan terbaru lewat kontak di bawah.",
  },
  network: { title: "Proposal gagal dimuat", description: "Periksa koneksi internet, lalu coba lagi." },
};

export function PublicProposal({ token, business }: { token: string; business: BusinessProfile }) {
  const [proposal, setProposal] = useState<ProposalView | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [choice, setChoice] = useState<"ACCEPT" | "REJECT" | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/proposal/${token}`, { cache: "no-store" });
      if (!res.ok) {
        setFailure(res.status === 410 ? "expired" : res.status === 404 ? "missing" : "network");
        return;
      }
      setProposal(await res.json());
      setFailure(null);
    } catch {
      setFailure("network");
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async () => {
    if (!choice || !proposal) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/public/proposal/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: choice }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok) setProposal({ ...proposal, status: payload.status });
      else {
        toast.error(payload.error || "Jawaban belum tersimpan. Coba lagi.");
        await load();
      }
      setChoice(null);
    } catch {
      toast.error("Jawaban belum tersimpan. Periksa koneksi, lalu coba lagi.");
    } finally {
      setSaving(false);
    }
  };

  const contact = (
    <footer className="mx-auto max-w-4xl border-t border-brand-border px-5 py-8 text-sm text-brand-muted @2xl:px-8">
      <p className="font-semibold text-brand-text">{business.name}</p>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {business.phone && <span>{business.phone}</span>}
        {business.email && (
          <a className="text-brand-primary underline underline-offset-4" href={`mailto:${business.email}`}>
            {business.email}
          </a>
        )}
        {business.website && <span>{business.website}</span>}
      </p>
    </footer>
  );

  if (!proposal) {
    return (
      <>
        <main className="mx-auto max-w-4xl px-5 py-16 @2xl:px-8">
          {failure ? (
            <>
              <h1 className="sr-only">Proposal</h1>
              <ErrorState {...FAILURE_COPY[failure]} onRetry={failure === "network" ? load : undefined} />
            </>
          ) : (
            <LoadingState label="Memuat proposal..." />
          )}
        </main>
        {contact}
      </>
    );
  }

  const sections = readSections(proposal.content).filter((section) => section.body.trim());
  const items = readItems(proposal.items);
  const money = (amount: number) => formatCurrency(amount, proposal.currency);
  const name = proposal.client?.name ?? proposal.prospectName ?? "Anda";
  const open = proposal.status === "SENT" || proposal.status === "VIEWED";

  const download = () =>
    downloadProposalPdf({
      ...proposal,
      clientName: name,
      clientCompany: proposal.client?.company,
      sections,
      items,
      business,
      approvalUrl: window.location.href,
    }).catch(() => toast.error("PDF gagal dibuat. Coba lagi."));

  return (
    <>
      <header className="bg-[#0047AB] text-white @4xl:[clip-path:polygon(0_0,100%_0,calc(100%-7rem)_100%,0_100%)]">
        <div className="mx-auto max-w-4xl px-5 pb-10 pt-8 @2xl:px-8 @2xl:pb-14">
          <p className="flex items-center gap-3 font-semibold">
            <BrandMark width={48} className="text-white" />
            {business.name}
          </p>
          <h1 className="mt-12 max-w-2xl text-balance break-words font-serif text-3xl font-bold leading-tight @2xl:mt-16 @2xl:text-5xl">
            {proposal.title}
          </h1>
          <p className="mt-4 text-lg">
            Proposal untuk {name}
            {proposal.client?.company ? `, ${proposal.client.company}` : ""}
          </p>
          {open && proposal.expiresAt && <p className="mt-1">Berlaku sampai {formatDate(proposal.expiresAt, "long")}</p>}
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 py-10 @2xl:px-8 @2xl:py-14">
        {!open && (
          <p
            role="status"
            className={`mb-10 rounded-lg border p-4 ${
              proposal.status === "ACCEPTED"
                ? "border-brand-success/25 bg-brand-success/10 text-brand-success"
                : "border-brand-border bg-brand-surface text-brand-text"
            }`}
          >
            {proposal.status === "ACCEPTED"
              ? `Proposal ini sudah disetujui. ${business.name} akan menghubungi Anda untuk memulai proyek.`
              : "Proposal ini sudah ditolak. Hubungi kami kalau ingin membahas penawaran lain."}
          </p>
        )}

        <div className="space-y-10">
          {sections.map((section, index) => (
            <section key={index} className="grid gap-3 @3xl:grid-cols-[13rem_minmax(0,1fr)] @3xl:gap-8">
              <h2 className="font-serif text-xl font-bold">{section.title}</h2>
              <p className="max-w-prose whitespace-pre-wrap break-words text-base leading-relaxed">{section.body}</p>
            </section>
          ))}
        </div>

        <section className="mt-14 border-t-2 border-brand-primary pt-6">
          <h2 className="font-serif text-xl font-bold">Biaya</h2>
          {items.length > 0 && (
            <ul className="mt-4 divide-y divide-brand-border">
              {items.map((item, index) => (
                <li key={index} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="break-words">{item.description}</p>
                    {item.quantity !== 1 && (
                      <p className="text-sm text-brand-muted">
                        {item.quantity.toLocaleString("id-ID")} x {money(item.rate)}
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 font-medium tabular-nums">{money(item.quantity * item.rate)}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 flex flex-wrap items-baseline justify-between gap-2 border-t border-brand-border pt-4">
            <span>Total</span>
            <span className="text-3xl font-bold tabular-nums text-brand-primary">{money(proposal.total)}</span>
          </p>
        </section>

        <section className="mt-12 space-y-4" aria-label="Jawaban proposal">
          {open && (
            <>
              <p className="max-w-prose text-base">
                Setujui proposal ini kalau lingkup dan biayanya sudah sesuai. Masih ada yang ingin diubah? Tanyakan dulu lewat WhatsApp.
              </p>
              <div className="flex flex-col gap-3 @lg:flex-row">
                <Button size="lg" onClick={() => setChoice("ACCEPT")}>
                  Setujui proposal
                </Button>
                {business.phone && (
                  <a
                    className={buttonClass({ variant: "outline", size: "lg" })}
                    target="_blank"
                    rel="noreferrer"
                    href={whatsappUrl(business.phone, `Halo ${business.name}, saya ingin bertanya tentang proposal "${proposal.title}".`)}
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Tanya lewat WhatsApp
                  </a>
                )}
                <Button size="lg" variant="ghost" onClick={() => setChoice("REJECT")}>
                  Tolak
                </Button>
              </div>
            </>
          )}
          <Button variant="ghost" className="-ml-4" icon={<FileDown className="h-4 w-4" />} onClick={download}>
            Unduh versi PDF
          </Button>
        </section>
      </main>
      {contact}

      <ConfirmModal
        isOpen={choice !== null}
        onClose={() => setChoice(null)}
        onConfirm={decide}
        title={choice === "ACCEPT" ? "Setujui proposal ini?" : "Tolak proposal ini?"}
        description={
          choice === "ACCEPT"
            ? `Anda menyetujui lingkup kerja dan biaya ${money(proposal.total)}. Jawaban ini tidak bisa diubah dari halaman ini.`
            : "Jawaban ini tidak bisa diubah dari halaman ini."
        }
        confirmText={choice === "ACCEPT" ? "Ya, setujui" : "Ya, tolak"}
        variant={choice === "ACCEPT" ? "primary" : "danger"}
        loading={saving}
      />
    </>
  );
}
