"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/services/invoice/calculator";

export interface PaymentReceiptItem {
  id: string;
  amount: number;
  amountMinor: number;
  currency: string;
  receivedOn: string;
  note: string | null;
  label: "DP" | "Cicilan" | "Pelunasan" | "Dibatalkan";
  voidedAt: string | null;
  voidReason: string | null;
}

export function PaymentHistory({
  payments,
  onCancel,
  busy,
}: {
  payments: PaymentReceiptItem[];
  onCancel: (paymentId: string, reason: string) => Promise<boolean>;
  busy: boolean;
}) {
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  if (payments.length === 0) return <p className="text-sm text-brand-muted">Belum ada pembayaran yang dicatat.</p>;

  const confirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (cancelling && (await onCancel(cancelling, reason.trim()))) setCancelling(null);
  };

  return (
    <ul className="divide-y divide-brand-border border-y border-brand-border text-sm">
      {payments.map((payment) => {
        const voided = Boolean(payment.voidedAt);
        return (
          <li key={payment.id} className="space-y-3 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="min-w-0 flex-1 basis-40">
                <Badge tone={voided ? "neutral" : payment.label === "Pelunasan" ? "success" : "primary"}>{payment.label}</Badge>
                <p className="break-words text-brand-muted">
                  {formatDate(payment.receivedOn)}
                  {payment.note && `, ${payment.note}`}
                  {voided && payment.voidReason && `. Alasan: ${payment.voidReason}`}
                </p>
              </div>
              <span className={`font-semibold tabular-nums ${voided ? "text-brand-muted line-through" : "text-brand-text"}`}>
                {formatCurrency(payment.amount, payment.currency)}
              </span>
              {!voided && cancelling !== payment.id && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="Batalkan penerimaan"
                  disabled={busy}
                  onClick={() => {
                    setCancelling(payment.id);
                    setReason("");
                  }}
                >
                  Batalkan
                </Button>
              )}
            </div>
            {cancelling === payment.id && (
              <form onSubmit={confirm} className="space-y-3">
                <Input label="Alasan pembatalan" required value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setCancelling(null)}>
                    Tidak jadi
                  </Button>
                  <Button type="submit" size="sm" variant="danger" loading={busy} disabled={!reason.trim()}>
                    Batalkan pembayaran ini
                  </Button>
                </div>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
