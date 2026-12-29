"use client";

import { useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
import { Button, buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatDate } from "@/lib/dates";
import { proposalMessage, whatsappNumber, whatsappUrl } from "@/lib/whatsapp";

export interface SharedProposal {
  id: string;
  token: string;
  title: string;
  clientName: string;
  phone?: string | null;
  expiresAt?: string | null;
}

export function ShareProposalModal({
  proposal,
  onClose,
  onRevoked,
}: {
  proposal: SharedProposal | null;
  onClose: () => void;
  onRevoked?: () => void;
}) {
  const [revoking, setRevoking] = useState(false);
  if (!proposal) return null;

  const url = `${window.location.origin}/proposal/${proposal.token}`;
  const message = proposalMessage({ ...proposal, url });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Tautan proposal disalin.");
    } catch {
      toast.error("Browser menolak akses salin. Pilih tautannya lalu salin manual.");
    }
  };

  const revoke = async () => {
    setRevoking(true);
    try {
      const res = await fetch(`/api/proposals/${proposal.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revokedAt: new Date().toISOString() }),
      });
      if (!res.ok) throw new Error();
      toast.success("Tautan ditarik. Klien tidak bisa membukanya lagi.");
      onRevoked?.();
      onClose();
    } catch {
      toast.error("Tautan belum berhasil ditarik. Coba lagi.");
    } finally {
      setRevoking(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Bagikan proposal"
      description={
        proposal.expiresAt ? `Tautan berlaku sampai ${formatDate(proposal.expiresAt, "long")}.` : "Tautan ini bisa dibuka tanpa login."
      }
    >
      <div className="flex items-end gap-2">
        <Input label="Tautan untuk klien" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" variant="outline" icon={<Copy className="h-4 w-4" />} onClick={copy}>
          Salin
        </Button>
      </div>
      <a
        href={whatsappUrl(proposal.phone, message)}
        target="_blank"
        rel="noreferrer"
        className={buttonClass({ className: "mt-4 w-full" })}
      >
        <MessageCircle className="h-4 w-4" aria-hidden="true" />
        Kirim lewat WhatsApp
      </a>
      <p className="mt-2 text-sm text-brand-muted">
        {whatsappNumber(proposal.phone)
          ? `Membuka chat ${proposal.phone} dengan pesan yang sudah terisi.`
          : "Nomor klien belum ada, jadi WhatsApp akan meminta Anda memilih kontak."}
      </p>
      {onRevoked && (
        <Button type="button" variant="ghost" className="mt-4 w-full text-brand-danger" loading={revoking} onClick={revoke}>
          Tarik tautan ini
        </Button>
      )}
    </Modal>
  );
}
