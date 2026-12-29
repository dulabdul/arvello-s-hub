"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { Input, Textarea } from "@/components/ui/Input";
import { ErrorState, LoadingState } from "@/components/ui/States";
import type { BankAccount, BusinessProfile } from "@/lib/business";
import { errorText, sendJson } from "@/lib/client/api";
import { invalidateCache } from "@/lib/client/queryCache";

const MAX_ACCOUNTS = 5;

export function BusinessProfileForm() {
  const [values, setValues] = useState<BusinessProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/settings/business", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setValues(await res.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) return <ErrorState title="Identitas usaha gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />;
  if (!values) return <LoadingState label="Memuat identitas usaha..." />;

  const set = (patch: Partial<BusinessProfile>) => setValues({ ...values, ...patch });
  const setAccount = (index: number, patch: Partial<BankAccount>) =>
    set({ bankAccounts: values.bankAccounts.map((account, i) => (i === index ? { ...account, ...patch } : account)) });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await sendJson("/api/settings/business", "PUT", values);
      invalidateCache("/api/settings/business");
      toast.success("Identitas usaha tersimpan. PDF berikutnya memakai data ini.");
    } catch (cause) {
      setError(errorText(cause, "Belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-6">
      <FormError message={error} />
      <div className="grid gap-4 @xl:grid-cols-2">
        <Input label="Nama usaha" required value={values.name} onChange={(e) => set({ name: e.target.value })} />
        <Input label="Nomor WhatsApp" type="tel" value={values.phone} onChange={(e) => set({ phone: e.target.value })} />
        <Input label="Email" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} />
        <Input label="Situs web" value={values.website} onChange={(e) => set({ website: e.target.value })} />
      </div>
      <Textarea label="Alamat (opsional)" rows={2} value={values.address} onChange={(e) => set({ address: e.target.value })} />

      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold text-brand-text">Rekening untuk pembayaran</legend>
        {values.bankAccounts.map((account, index) => (
          <div key={index} className="grid items-end gap-3 @xl:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem]">
            <Input label="Bank" required value={account.bank} onChange={(e) => setAccount(index, { bank: e.target.value })} />
            <Input
              label="Nomor rekening"
              required
              inputMode="numeric"
              value={account.number}
              onChange={(e) => setAccount(index, { number: e.target.value })}
            />
            <Input label="Atas nama" required value={account.holder} onChange={(e) => setAccount(index, { holder: e.target.value })} />
            <IconButton
              label={`Hapus rekening ${account.bank || index + 1}`}
              tone="danger"
              className="justify-self-end md:h-11 md:w-11"
              onClick={() => set({ bankAccounts: values.bankAccounts.filter((_account, i) => i !== index) })}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        {values.bankAccounts.length < MAX_ACCOUNTS && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => set({ bankAccounts: [...values.bankAccounts, { bank: "", number: "", holder: "" }] })}
          >
            Tambah rekening
          </Button>
        )}
      </fieldset>

      <div className="grid gap-4 @xl:grid-cols-[12rem_minmax(0,1fr)]">
        <Input
          label="Jatuh tempo bawaan (hari)"
          type="number"
          inputMode="numeric"
          min={0}
          max={90}
          required
          value={values.invoiceDueDays}
          onChange={(e) => set({ invoiceDueDays: Number(e.target.value) })}
        />
        <Textarea label="Catatan di invoice" rows={3} value={values.invoiceNote} onChange={(e) => set({ invoiceNote: e.target.value })} />
      </div>
      <Button type="submit" loading={saving}>
        Simpan identitas usaha
      </Button>
    </form>
  );
}
