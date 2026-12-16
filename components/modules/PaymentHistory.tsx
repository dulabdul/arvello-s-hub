"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { RotateCcw } from "lucide-react";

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

interface PaymentHistoryProps {
  payments: PaymentReceiptItem[];
  onVoid: (paymentId: string, reason: string) => Promise<void>;
  busy?: boolean;
}

export function PaymentHistory({ payments, onVoid, busy }: PaymentHistoryProps) {
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  if (payments.length === 0) {
    return (
      <p className="text-xs text-brand-muted py-2">
        Belum ada pembayaran yang dicatat untuk invoice ini.
      </p>
    );
  }

  const handleConfirmVoid = async (paymentId: string) => {
    if (!reason.trim()) return;
    await onVoid(paymentId, reason.trim());
    setVoidingId(null);
    setReason("");
  };

  return (
    <div className="divide-y divide-brand-border rounded-lg border border-brand-border text-xs">
      {payments.map((p) => {
        const isVoided = Boolean(p.voidedAt);
        return (
          <div key={p.id} className="p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    isVoided
                      ? "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                      : p.label === "Pelunasan"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900"
                        : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900"
                  }`}
                >
                  {p.label}
                </span>
                <span className="text-brand-muted">{p.receivedOn}</span>
                {p.note && <span className="text-brand-muted truncate">· {p.note}</span>}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-semibold ${
                    isVoided ? "line-through text-brand-muted" : "text-brand-text"
                  }`}
                >
                  {formatCurrency(p.amount, p.currency)}
                </span>
                {!isVoided && voidingId !== p.id && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setVoidingId(p.id);
                      setReason("");
                    }}
                    className="p-1.5 rounded text-brand-muted hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Batalkan penerimaan (salah input)"
                    aria-label="Batalkan penerimaan"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {isVoided && p.voidReason && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400">
                Dibatalkan: {p.voidReason}
              </p>
            )}

            {voidingId === p.id && (
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <Input
                  placeholder="Alasan pembatalan (wajib)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busy || !reason.trim()}
                    onClick={() => handleConfirmVoid(p.id)}
                  >
                    Konfirmasi Batal
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setVoidingId(null)}
                  >
                    Tutup
                  </Button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
