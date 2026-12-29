"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import { formatDate } from "@/lib/dates";
import type { InvoiceData } from "@/lib/db/store";
import { formatCurrency } from "@/lib/services/invoice/calculator";

interface Delivery {
  id: string;
  kind: string;
  status: string;
  createdAt: string;
}

const KIND_LABEL: Record<string, string> = { INVOICE_SEND: "Invoice", INVOICE_REMINDER: "Pengingat" };
const STATUS_LABEL: Record<string, string> = {
  PENDING: "menunggu dikirim",
  CLAIMED: "sedang dikirim",
  SENT: "terkirim",
  FAILED: "gagal terkirim",
  UNCERTAIN: "belum pasti terkirim",
  CANCELLED: "dibatalkan",
};

async function loadDeliveries(url: string, signal?: AbortSignal): Promise<Delivery[]> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("Riwayat email gagal dimuat");
  return (await res.json()).deliveries ?? [];
}

export function SendInvoiceEmailModal({
  invoice,
  onClose,
  onSent,
}: {
  invoice: InvoiceData;
  onClose: () => void;
  onSent: () => void;
}) {
  const url = `/api/invoices/${invoice.id}/send`;
  const [recipientEmail, setRecipientEmail] = useState(invoice.clientEmail ?? "");
  const [resend, setResend] = useState(false);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    loadDeliveries(url, controller.signal)
      .then(setDeliveries)
      .catch(() => {
        if (!controller.signal.aborted) setError("Riwayat email gagal dimuat. Periksa dulu apakah invoice ini sudah pernah dikirim.");
      });
    return () => controller.abort();
  }, [url]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      const { status } = await sendJson<{ status: string }>(url, "POST", { recipientEmail, resend });
      if (status === "SENT") toast.success(`${invoice.number} terkirim ke ${recipientEmail}.`);
      else toast.warning(`${invoice.number} belum terkirim. Email masuk antrean dan dikirim otomatis saat layanan email siap.`);
      onSent();
      onClose();
    } catch (cause) {
      setError(errorText(cause, "Email belum dikirim. Periksa koneksi, lalu coba lagi."));
      // The failed attempt is in the history now, and the choice to send again appears with it.
      loadDeliveries(url).then(setDeliveries, () => {});
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Kirim ${invoice.number} lewat email`}
      description={`${invoice.clientName}, ${formatCurrency(invoice.total, invoice.currency)}, jatuh tempo ${formatDate(invoice.dueDate)}. PDF dilampirkan.`}
    >
      <form onSubmit={send} className="space-y-4">
        <FormError message={error} />
        <Input label="Email penerima" type="email" required value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} />
        {deliveries.length > 0 && (
          <div className="space-y-2 text-sm">
            <h3 className="font-semibold text-brand-text">Riwayat email</h3>
            <ul className="space-y-1 text-brand-muted">
              {deliveries.map((delivery) => (
                <li key={delivery.id}>
                  {KIND_LABEL[delivery.kind] ?? "Email"} {formatDate(delivery.createdAt)}: {STATUS_LABEL[delivery.status] ?? "status belum diketahui"}
                </li>
              ))}
            </ul>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-brand-text">
              <input
                type="checkbox"
                className="h-5 w-5 accent-brand-primary"
                checked={resend}
                onChange={(e) => setResend(e.target.checked)}
              />
              Kirim lagi walau sudah pernah dikirim
            </label>
          </div>
        )}
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={sending}>
            Kirim invoice
          </Button>
        </div>
      </form>
    </Modal>
  );
}
