"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { CurrencyInput, Input, Select } from "@/components/ui/Input";
import { FormError } from "@/components/ui/FormError";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import { fetchJsonCached } from "@/lib/client/queryCache";
import { wibDate } from "@/lib/dates";
import type { ProjectData } from "@/lib/db/store";

export interface RecurringValues {
  id?: string;
  type: "INCOME" | "EXPENSE";
  title: string;
  amount: number;
  currency: string;
  intervalMonths: number;
  nextDate: string;
  dueInDays: number;
  category: string | null;
  projectId: string | null;
  domainId: string | null;
  active: boolean;
}

const BLANK: RecurringValues = {
  type: "INCOME",
  title: "",
  amount: 0,
  currency: "IDR",
  intervalMonths: 1,
  nextDate: "",
  dueInDays: 7,
  category: null,
  projectId: null,
  domainId: null,
  active: true,
};

export const INTERVAL_LABEL: Record<number, string> = {
  1: "Setiap bulan",
  3: "Setiap 3 bulan",
  6: "Setiap 6 bulan",
  12: "Setiap tahun",
  24: "Setiap 2 tahun",
};

export function RecurringFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial?: Partial<RecurringValues>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<RecurringValues>({ ...BLANK, nextDate: wibDate(), ...initial });
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<RecurringValues>) => setValues((current) => ({ ...current, ...patch }));

  useEffect(() => {
    fetchJsonCached<ProjectData[]>("/api/projects?lite=1", true)
      .then(setProjects)
      .catch(() => setError("Daftar proyek gagal dimuat. Tutup lalu buka lagi formulir ini."));
  }, []);

  const billing = values.type === "INCOME";
  const currency = billing ? (projects.find((project) => project.id === values.projectId)?.currency ?? values.currency) : values.currency;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (billing && !values.projectId) return setError("Pilih proyek yang akan ditagih.");
    setSaving(true);
    try {
      const { id, ...body } = values;
      await sendJson(id ? `/api/recurring/${id}` : "/api/recurring", id ? "PUT" : "POST", {
        type: body.type,
        title: body.title,
        amount: body.amount,
        currency,
        intervalMonths: body.intervalMonths,
        nextDate: body.nextDate,
        dueInDays: body.dueInDays,
        category: body.category,
        projectId: body.projectId,
        domainId: body.domainId,
        active: body.active,
      });
      toast.success("Jadwal tersimpan.");
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorText(cause, "Jadwal belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={values.id ? "Ubah jadwal" : "Jadwal baru"}
      description={
        billing
          ? "Draf invoice dibuat otomatis pada tanggalnya. Anda memeriksa dulu sebelum terbit."
          : "Biaya ini masuk ke perkiraan arus kas dan mengingatkan Anda saat waktunya bayar."
      }
    >
      <form onSubmit={save} className="space-y-4">
        <FormError message={error} />
        <Select
          label="Jenis"
          value={values.type}
          onChange={(e) => set({ type: e.target.value as RecurringValues["type"] })}
          options={[
            { value: "INCOME", label: "Tagihan ke klien" },
            { value: "EXPENSE", label: "Biaya yang saya bayar" },
          ]}
        />
        <Input
          label={billing ? "Untuk layanan apa" : "Nama biaya"}
          required
          value={values.title}
          onChange={(e) => set({ title: e.target.value })}
        />
        {billing ? (
          <Select
            label="Proyek"
            required
            value={values.projectId ?? ""}
            onChange={(e) => set({ projectId: e.target.value })}
            options={[
              { value: "", label: "Pilih proyek", disabled: true },
              ...projects.map((project) => ({ value: project.id, label: `${project.name} (${project.clientName})` })),
            ]}
          />
        ) : (
          <div className="grid gap-4 @md:grid-cols-2">
            <Select
              label="Mata uang"
              value={values.currency}
              onChange={(e) => set({ currency: e.target.value })}
              options={[
                { value: "IDR", label: "Rupiah (IDR)" },
                { value: "USD", label: "Dolar AS (USD)" },
              ]}
            />
            <Input
              label="Kategori (opsional)"
              value={values.category ?? ""}
              onChange={(e) => set({ category: e.target.value || null })}
            />
          </div>
        )}
        <div className="grid gap-4 @md:grid-cols-2">
          <CurrencyInput
            key={currency}
            label="Nominal"
            required
            prefix={currency === "USD" ? "$" : "Rp"}
            allowDecimal={currency === "USD"}
            value={values.amount}
            onChange={(amount) => set({ amount })}
          />
          <Select
            label="Berulang"
            value={String(values.intervalMonths)}
            onChange={(e) => set({ intervalMonths: Number(e.target.value) })}
            options={Object.entries(INTERVAL_LABEL).map(([value, label]) => ({ value, label }))}
          />
          <Input
            label={billing ? "Tagihan berikutnya" : "Bayar berikutnya"}
            type="date"
            required
            value={values.nextDate}
            onChange={(e) => set({ nextDate: e.target.value })}
          />
          {billing && (
            <Input
              label="Jatuh tempo (hari)"
              type="number"
              inputMode="numeric"
              min={0}
              max={90}
              required
              value={values.dueInDays}
              onChange={(e) => set({ dueInDays: Number(e.target.value) })}
            />
          )}
        </div>
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={saving}>
            Simpan jadwal
          </Button>
        </div>
      </form>
    </Modal>
  );
}
