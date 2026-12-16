"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { CurrencyInput, Input } from "@/components/ui/Input";
import { InvoiceData } from "@/lib/db/store";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { minorToAmount, parseAmountToMinor } from "@/lib/services/invoice/balance";
import { PaymentHistory, PaymentReceiptItem } from "./PaymentHistory";
import { toast } from "sonner";

interface InvoicePaymentModalProps {
  invoice: InvoiceData | null;
  initialMode?: "partial" | "settle";
  onClose: () => void;
  onSaved: () => void;
}

function todayWibString(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().split("T")[0];
}

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

interface ModalBalanceState {
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  paymentState: "UNPAID" | "PARTIAL" | "PAID";
}

function deriveInitialBalance(invoice: InvoiceData | null): ModalBalanceState {
  if (!invoice) {
    return { totalMinor: 0, paidMinor: 0, remainingMinor: 0, paymentState: "UNPAID" };
  }
  try {
    const totalMinor = parseAmountToMinor(invoice.total, invoice.currency);
    const paidAmount =
      invoice.paidAmount !== undefined
        ? invoice.paidAmount
        : invoice.status === "PAID"
          ? invoice.total
          : 0;
    const paidMinor = Math.min(totalMinor, Math.max(0, parseAmountToMinor(paidAmount, invoice.currency)));
    const remainingMinor = Math.max(0, totalMinor - paidMinor);
    const paymentState: "UNPAID" | "PARTIAL" | "PAID" =
      remainingMinor === 0 && totalMinor > 0
        ? "PAID"
        : paidMinor > 0
          ? "PARTIAL"
          : "UNPAID";
    return { totalMinor, paidMinor, remainingMinor, paymentState };
  } catch {
    return { totalMinor: 0, paidMinor: 0, remainingMinor: 0, paymentState: "UNPAID" };
  }
}

export function InvoicePaymentModal({
  invoice,
  initialMode = "partial",
  onClose,
  onSaved,
}: InvoicePaymentModalProps) {
  const [balance, setBalance] = useState<ModalBalanceState>(() => deriveInitialBalance(invoice));
  const [payments, setPayments] = useState<PaymentReceiptItem[]>([]);
  const [loading, setLoading] = useState(Boolean(invoice));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [amountValue, setAmountValue] = useState<number>(0);
  const [receivedOn, setReceivedOn] = useState(todayWibString);
  const [note, setNote] = useState("");
  const [paymentKey, setPaymentKey] = useState(createUuid);

  const activeInvoiceIdRef = useRef<string | null>(invoice?.id ?? null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadPayments = useCallback(async (invoiceId: string, currency: string, mode: "partial" | "settle") => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    activeInvoiceIdRef.current = invoiceId;

    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/invoices/${invoiceId}/payments`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (controller.signal.aborted || activeInvoiceIdRef.current !== invoiceId) return;
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        if (controller.signal.aborted || activeInvoiceIdRef.current !== invoiceId) return;
        setError(err.error || "Gagal memuat saldo pembayaran.");
        return;
      }
      const data = await res.json();
      if (controller.signal.aborted || activeInvoiceIdRef.current !== invoiceId) return;
      setBalance(data.balance);
      setPayments(data.payments ?? []);
      if (data.balance.remainingMinor > 0 && mode === "settle") {
        setAmountValue(minorToAmount(data.balance.remainingMinor, currency));
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      if (activeInvoiceIdRef.current === invoiceId) {
        setError("Gagal memuat saldo pembayaran.");
      }
    } finally {
      if (!controller.signal.aborted && activeInvoiceIdRef.current === invoiceId) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!invoice) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      activeInvoiceIdRef.current = null;
      setBalance(deriveInitialBalance(null));
      setPayments([]);
      setError("");
      setLoading(false);
      setSubmitting(false);
      setAmountValue(0);
      setNote("");
      return;
    }

    const initialBal = deriveInitialBalance(invoice);
    setBalance(initialBal);
    setPayments([]);
    setError("");
    setSubmitting(false);
    setReceivedOn(todayWibString());
    setNote("");
    setPaymentKey(createUuid());
    setAmountValue(
      initialMode === "settle" && initialBal.remainingMinor > 0
        ? minorToAmount(initialBal.remainingMinor, invoice.currency)
        : 0,
    );
    void loadPayments(invoice.id, invoice.currency, initialMode);

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [invoice, initialMode, loadPayments]);

  const previewRemaining = useMemo(() => {
    if (!invoice) return null;
    if (!amountValue || !Number.isFinite(amountValue) || amountValue <= 0) return null;
    try {
      const minor = parseAmountToMinor(amountValue, invoice.currency);
      const rem = balance.remainingMinor - minor;
      return rem;
    } catch {
      return null;
    }
  }, [amountValue, balance.remainingMinor, invoice]);

  if (!invoice) return null;

  const isDraft = invoice.status === "DRAFT";
  const remainingDisplay = minorToAmount(balance.remainingMinor, invoice.currency);
  const paidDisplay = minorToAmount(balance.paidMinor, invoice.currency);
  const totalDisplay = minorToAmount(balance.totalMinor, invoice.currency);

  const handleFillRemaining = () => {
    setAmountValue(remainingDisplay);
    setPaymentKey(createUuid());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    let amountMinor: number;
    try {
      amountMinor = parseAmountToMinor(amountValue, invoice.currency);
      if (amountMinor <= 0) {
        setError("Nominal pembayaran harus lebih dari nol.");
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nominal tidak valid.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor,
          receivedOn,
          paymentKey,
          ...(note.trim() ? { note: note.trim() } : {}),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = payload.error || "Gagal mencatat pembayaran.";
        setError(message);
        toast.error(message);
        if (res.status === 409) {
          await loadPayments(invoice.id, invoice.currency, "partial");
          setPaymentKey(createUuid());
        }
        return;
      }

      toast.success(
        payload.balance?.remainingMinor === 0
          ? "Pelunasan invoice berhasil dicatat."
          : "Pembayaran DP/cicilan berhasil dicatat.",
      );
      setAmountValue(0);
      setNote("");
      setPaymentKey(createUuid());
      await loadPayments(invoice.id, invoice.currency, "partial");
      onSaved();
    } catch {
      const message = "Terjadi kesalahan jaringan. Klik simpan lagi untuk mencoba ulang dengan aman.";
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVoid = async (paymentId: string, reason: string) => {
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/payments/${paymentId}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = payload.error || "Gagal membatalkan pembayaran.";
        setError(message);
        toast.error(message);
        return;
      }
      toast.success("Pembayaran berhasil dibatalkan dan saldo diperbarui.");
      await loadPayments(invoice.id, invoice.currency, "partial");
      onSaved();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={!!invoice}
      onClose={onClose}
      title={`Pembayaran Invoice ${invoice.number}`}
      description={`${invoice.clientName} · ${invoice.projectName}`}
      maxWidth="lg"
    >
      <div className="space-y-5">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Balance Summary */}
        <div className="grid grid-cols-3 gap-3 p-3.5 rounded-xl border border-brand-border bg-brand-bg/40 text-xs">
          <div>
            <span className="text-brand-muted block">Total Invoice</span>
            <span className="font-bold text-sm text-brand-text">
              {formatCurrency(totalDisplay, invoice.currency)}
            </span>
          </div>
          <div>
            <span className="text-brand-muted block">Sudah Diterima</span>
            <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400">
              {formatCurrency(paidDisplay, invoice.currency)}
            </span>
          </div>
          <div>
            <span className="text-brand-muted block">Sisa Tagihan</span>
            <span className="font-bold text-sm text-brand-primary">
              {formatCurrency(remainingDisplay, invoice.currency)}
            </span>
          </div>
        </div>

        {/* Record Payment Form */}
        {isDraft ? (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
            Invoice masih berstatus Draft. Terbitkan invoice terlebih dahulu sebelum mencatat pembayaran.
          </div>
        ) : balance.remainingMinor > 0 ? (
          <form onSubmit={handleSubmit} className="space-y-3 border border-brand-border rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-brand-text">Catat Pembayaran Baru</h4>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleFillRemaining}
                disabled={submitting}
              >
                Lunasi sisa
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CurrencyInput
                label={`Nominal Diterima (${invoice.currency})`}
                prefix={invoice.currency === "IDR" ? "Rp" : "$"}
                allowDecimal={invoice.currency !== "IDR"}
                required
                placeholder={invoice.currency === "IDR" ? "500.000" : "10,00"}
                value={amountValue}
                onChange={(val) => {
                  setAmountValue(val);
                  setPaymentKey(createUuid());
                }}
              />
              <Input
                label="Tanggal Terima (WIB)"
                type="date"
                required
                value={receivedOn}
                onChange={(e) => {
                  setReceivedOn(e.target.value);
                  setPaymentKey(createUuid());
                }}
              />
            </div>

            <Input
              label="Catatan (Opsional)"
              placeholder="Contoh: DP 25% via transfer BCA"
              maxLength={500}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setPaymentKey(createUuid());
              }}
            />

            {previewRemaining !== null && (
              <p className="text-xs text-brand-muted">
                Pratinjau sisa setelah simpan:{" "}
                <strong className={previewRemaining < 0 ? "text-rose-600" : "text-brand-text"}>
                  {previewRemaining < 0
                    ? "Melebihi sisa tagihan!"
                    : formatCurrency(minorToAmount(previewRemaining, invoice.currency), invoice.currency)}
                </strong>
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
                Tutup
              </Button>
              <Button
                type="submit"
                disabled={submitting || amountValue <= 0 || (previewRemaining !== null && previewRemaining < 0)}
              >
                {submitting ? "Menyimpan..." : "Catat pembayaran"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
            Invoice sudah lunas. Gunakan riwayat di bawah jika perlu membatalkan penerimaan yang salah input.
          </div>
        )}

        {/* Payment History */}
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-brand-text">Riwayat Penerimaan</h4>
          {loading ? (
            <p className="text-xs text-brand-muted">Memuat riwayat...</p>
          ) : (
            <PaymentHistory key={invoice.id} payments={payments} onVoid={handleVoid} busy={submitting} />
          )}
        </div>
      </div>
    </Modal>
  );
}
