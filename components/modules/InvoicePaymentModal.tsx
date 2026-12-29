"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { CurrencyInput, Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import { wibDate } from "@/lib/dates";
import type { InvoiceData } from "@/lib/db/store";
import { minorToAmount, parseAmountToMinor } from "@/lib/services/invoice/balance";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { PaymentHistory, type PaymentReceiptItem } from "./PaymentHistory";

interface Balance {
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
}

/** Mount with a `key` per invoice: all state belongs to that one invoice. */
export function InvoicePaymentModal({
  invoice,
  settle = false,
  onClose,
  onSaved,
}: {
  invoice: InvoiceData;
  settle?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { currency } = invoice;
  const url = `/api/invoices/${invoice.id}/payments`;
  const money = (minor: number) => formatCurrency(minorToAmount(minor, currency), currency);

  const [balance, setBalance] = useState<Balance | null>(null);
  const [payments, setPayments] = useState<PaymentReceiptItem[]>([]);
  const [amount, setAmount] = useState(0);
  const [receivedOn, setReceivedOn] = useState(() => wibDate());
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // The server ignores a repeated key, so a retry after a lost reply cannot record the payment twice.
  const [paymentKey, setPaymentKey] = useState(() => crypto.randomUUID());
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { balance: Balance; payments?: PaymentReceiptItem[] };
      if (controller.signal.aborted) return null;
      setBalance(data.balance);
      setPayments(data.payments ?? []);
      return data.balance;
    } catch {
      if (!controller.signal.aborted) setError("Saldo pembayaran gagal dimuat. Tutup lalu buka lagi.");
      return null;
    }
  }, [url]);

  useEffect(() => {
    void load().then((loaded) => {
      if (settle && loaded) setAmount(minorToAmount(loaded.remainingMinor, currency));
    });
    return () => request.current?.abort();
  }, [load, settle, currency]);

  const edit = (apply: () => void) => {
    apply();
    setPaymentKey(crypto.randomUUID());
  };

  let remainingAfter: number | null = null;
  if (balance && amount > 0) {
    try {
      remainingAfter = balance.remainingMinor - parseAmountToMinor(amount, currency);
    } catch {
      remainingAfter = null;
    }
  }
  const tooMuch = remainingAfter !== null && remainingAfter < 0;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const saved = await sendJson<{ balance?: Balance }>(url, "POST", {
        amountMinor: parseAmountToMinor(amount, currency),
        receivedOn,
        paymentKey,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.success(saved.balance?.remainingMinor === 0 ? `${invoice.number} lunas.` : "Pembayaran dicatat.");
      edit(() => {
        setAmount(0);
        setNote("");
      });
      await load();
      onSaved();
    } catch (cause) {
      setError(errorText(cause, "Jawaban server tidak diterima. Tekan Catat pembayaran sekali lagi, pembayaran tidak akan tercatat dobel."));
      await load();
    } finally {
      setSaving(false);
    }
  };

  const cancelPayment = async (paymentId: string, reason: string) => {
    setError("");
    setSaving(true);
    try {
      await sendJson(`${url}/${paymentId}/void`, "POST", { reason });
      toast.success("Penerimaan dibatalkan. Sisa tagihan sudah disesuaikan.");
      await load();
      onSaved();
      return true;
    } catch (cause) {
      setError(errorText(cause, "Penerimaan belum dibatalkan. Periksa koneksi, lalu coba lagi."));
      return false;
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Pembayaran ${invoice.number}`}
      description={`${invoice.clientName}, ${invoice.projectName}`}
      maxWidth="lg"
    >
      <div className="space-y-6">
        <FormError message={error} />
        {balance ? (
          <div>
            <p className="text-sm text-brand-muted">Sisa tagihan</p>
            <p className="text-3xl font-bold tabular-nums text-brand-text">{money(balance.remainingMinor)}</p>
            <p className="text-sm tabular-nums text-brand-muted">
              {money(balance.paidMinor)} sudah diterima dari {money(balance.totalMinor)}
            </p>
          </div>
        ) : (
          !error && (
            <p role="status" className="text-sm text-brand-muted">
              Memuat saldo...
            </p>
          )
        )}

        {invoice.status === "DRAFT" && (
          <p className="text-sm text-brand-warning">Invoice ini masih draf. Terbitkan dulu, baru pembayarannya bisa dicatat.</p>
        )}
        {invoice.status !== "DRAFT" && balance?.remainingMinor === 0 && (
          <p className="text-sm text-brand-success">Invoice sudah lunas. Kalau ada penerimaan yang salah catat, batalkan di riwayat.</p>
        )}
        {invoice.status !== "DRAFT" && balance && balance.remainingMinor > 0 && (
          <form onSubmit={save} className="space-y-4">
            <div className="grid items-start gap-4 @lg:grid-cols-2">
              <CurrencyInput
                label="Nominal diterima"
                prefix={currency === "USD" ? "$" : "Rp"}
                allowDecimal={currency === "USD"}
                required
                value={amount}
                onChange={(value) => edit(() => setAmount(value))}
              />
              <Input
                label="Tanggal diterima"
                type="date"
                required
                value={receivedOn}
                onChange={(e) => edit(() => setReceivedOn(e.target.value))}
              />
            </div>
            <Input
              label="Catatan (opsional)"
              maxLength={500}
              value={note}
              onChange={(e) => edit(() => setNote(e.target.value))}
            />
            {remainingAfter !== null && (
              <p aria-live="polite" className={`text-sm tabular-nums ${tooMuch ? "text-brand-danger" : "text-brand-muted"}`}>
                {tooMuch
                  ? `Nominal lebih ${money(-remainingAfter)} dari sisa tagihan.`
                  : remainingAfter === 0
                    ? "Invoice akan lunas."
                    : `Sisa setelah ini ${money(remainingAfter)}.`}
              </p>
            )}
            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => edit(() => setAmount(minorToAmount(balance.remainingMinor, currency)))}
              >
                Lunasi sisa
              </Button>
              <Button type="submit" loading={saving} disabled={amount <= 0 || tooMuch}>
                Catat pembayaran
              </Button>
            </div>
          </form>
        )}

        {balance && (
          <section aria-labelledby="riwayat-pembayaran">
            <h3 id="riwayat-pembayaran" className="mb-1 font-semibold text-brand-text">Riwayat</h3>
            <PaymentHistory payments={payments} onCancel={cancelPayment} busy={saving} />
          </section>
        )}
      </div>
    </Modal>
  );
}
