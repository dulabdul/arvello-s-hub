"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { InvoiceData } from "@/lib/db/store";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { Mail, RefreshCw } from "lucide-react";
import { toast } from "sonner";

type DeliveryRecord = {
  id: string;
  key: string;
  kind: string;
  status: string;
  attempts: number;
  errorCode: string | null;
  createdAt: string;
};

interface SendInvoiceEmailModalProps {
  invoice: InvoiceData | null;
  onClose: () => void;
  onQueued: () => void;
}

export function SendInvoiceEmailModal({
  invoice,
  onClose,
  onQueued,
}: SendInvoiceEmailModalProps) {
  const [recipientEmail, setRecipientEmail] = useState("");
  const [resend, setResend] = useState(false);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!invoice) return;
    setRecipientEmail(invoice.clientEmail || "");
    setResend(false);
    setError("");
    fetch(`/api/invoices/${invoice.id}/send`)
      .then((res) => (res.ok ? res.json() : { deliveries: [] }))
      .then((data) => setDeliveries(data.deliveries ?? []))
      .catch(() => setDeliveries([]));
  }, [invoice]);

  if (!invoice) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientEmail, resend }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = payload.error || "Gagal mengantrekan pengiriman invoice.";
        setError(message);
        toast.error(message);
        return;
      }
      toast.success("Pengiriman invoice telah masuk antrean.");
      onQueued();
      onClose();
    } catch {
      const message = "Terjadi kesalahan jaringan saat mengantrekan invoice.";
      setError(message);
      toast.error(message);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      isOpen={!!invoice}
      onClose={onClose}
      title={`Kirim Invoice ${invoice.number}`}
    >
      <form onSubmit={handleSend} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="p-3 rounded-lg border border-brand-border bg-brand-bg/40 text-xs space-y-1">
          <p className="font-semibold text-brand-text">
            {invoice.clientName} {invoice.clientCompany ? `(${invoice.clientCompany})` : ""}
          </p>
          <p className="text-brand-muted">Proyek: {invoice.projectName}</p>
          <p className="font-semibold text-brand-primary">
            Total: {formatCurrency(invoice.total, invoice.currency)} · Jatuh Tempo: {invoice.dueDate}
          </p>
          <p className="text-brand-muted">
            Lampiran: <code>Invoice_{invoice.number}.pdf</code>
          </p>
        </div>

        <Input
          label="Email Penerima"
          type="email"
          required
          placeholder="klien@perusahaan.com"
          value={recipientEmail}
          onChange={(e) => setRecipientEmail(e.target.value)}
        />

        {deliveries.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-brand-muted">Riwayat Antrean Email</p>
            <div className="max-h-32 overflow-y-auto divide-y divide-brand-border rounded-lg border border-brand-border text-xs">
              {deliveries.map((d) => (
                <div key={d.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="font-medium text-brand-text">{d.kind}</span>
                  <span className="text-brand-muted">
                    {d.status} (percobaan {d.attempts}{d.errorCode ? ` · ${d.errorCode}` : ""})
                  </span>
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-brand-muted cursor-pointer">
              <input
                type="checkbox"
                checked={resend}
                onChange={(e) => setResend(e.target.checked)}
              />
              <RefreshCw className="w-3.5 h-3.5" />
              Kirim ulang secara sengaja (buat entri audit baru)
            </label>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={sending}>
            Batal
          </Button>
          <Button type="submit" disabled={sending}>
            <Mail className="w-4 h-4 mr-1.5" />
            {sending ? "Mengantrekan..." : "Antrekan Pengiriman"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
