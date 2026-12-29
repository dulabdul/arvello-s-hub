"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { CurrencyInput, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import { fetchJsonCached, invalidateCache } from "@/lib/client/queryCache";
import { wibDate } from "@/lib/dates";
import type { ClientData } from "@/lib/db/store";
import { PROJECT_STATUS_MAP, type ContractType, type ProjectStatus } from "@/types/status";

export interface EditableProject {
  id: string;
  clientId: string;
  name: string;
  description?: string | null;
  status: ProjectStatus;
  contractType: ContractType;
  value: number;
  currency: string;
  hourlyRate?: number | null;
  startDate?: string | Date | null;
  deadline?: string | Date | null;
}

const dateValue = (value?: string | Date | null) => (value ? wibDate(value) : "");

export function ProjectFormModal({
  project,
  clientId = "",
  onClose,
  onSaved,
}: {
  project?: EditableProject;
  clientId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [clients, setClients] = useState<ClientData[]>([]);
  const [values, setValues] = useState({
    clientId: project?.clientId ?? clientId,
    name: project?.name ?? "",
    description: project?.description ?? "",
    status: project?.status ?? ("LEAD" as ProjectStatus),
    contractType: project?.contractType ?? ("FIXED" as ContractType),
    value: project?.value ?? 0,
    currency: project?.currency ?? "IDR",
    hourlyRate: project?.hourlyRate ?? 0,
    startDate: project ? dateValue(project.startDate) : wibDate(),
    deadline: dateValue(project?.deadline),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<typeof values>) => setValues((current) => ({ ...current, ...patch }));
  const hourly = values.contractType === "HOURLY";
  const money = { prefix: values.currency === "USD" ? "$" : "Rp", allowDecimal: values.currency === "USD" };

  useEffect(() => {
    if (project) return;
    fetchJsonCached<ClientData[]>("/api/clients", true)
      .then(setClients)
      .catch(() => setError("Daftar klien gagal dimuat. Tutup lalu buka lagi formulir ini."));
  }, [project]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!values.clientId) return setError("Pilih klien dulu.");
    if (values.deadline && values.startDate && values.deadline < values.startDate) {
      return setError("Tenggat tidak boleh sebelum tanggal mulai.");
    }
    setSaving(true);
    try {
      await sendJson(project ? `/api/projects/${project.id}` : "/api/projects", project ? "PUT" : "POST", {
        ...values,
        hourlyRate: hourly && values.hourlyRate > 0 ? values.hourlyRate : null,
      });
      invalidateCache("/api/");
      toast.success(project ? "Proyek diperbarui." : `Proyek "${values.name}" dibuat.`);
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorText(cause, "Proyek belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={project ? "Ubah proyek" : "Proyek baru"} maxWidth="lg">
      <form onSubmit={save} className="space-y-4">
        <FormError message={error} />
        {!project && (
          <Select
            label="Klien"
            required
            value={values.clientId}
            onChange={(e) => set({ clientId: e.target.value })}
            options={[
              { value: "", label: "Pilih klien", disabled: true },
              ...clients.map((client) => ({
                value: client.id,
                label: client.company ? `${client.name} (${client.company})` : client.name,
              })),
            ]}
          />
        )}
        <Input label="Nama proyek" required value={values.name} onChange={(e) => set({ name: e.target.value })} />
        <Textarea
          label="Deskripsi (opsional)"
          rows={3}
          value={values.description}
          onChange={(e) => set({ description: e.target.value })}
        />
        <div className="grid gap-4 @lg:grid-cols-2">
          <Select
            label="Status"
            value={values.status}
            onChange={(e) => set({ status: e.target.value as ProjectStatus })}
            options={Object.entries(PROJECT_STATUS_MAP).map(([value, { label }]) => ({ value, label }))}
          />
          <Select
            label="Mata uang"
            value={values.currency}
            onChange={(e) => set({ currency: e.target.value })}
            options={[
              { value: "IDR", label: "Rupiah (IDR)" },
              { value: "USD", label: "Dolar AS (USD)" },
            ]}
          />
          <Select
            label="Cara bayar"
            value={values.contractType}
            onChange={(e) => set({ contractType: e.target.value as ContractType })}
            options={[
              { value: "FIXED", label: "Harga tetap" },
              { value: "HOURLY", label: "Per jam" },
            ]}
          />
          {hourly && (
            <CurrencyInput
              key={`rate-${values.currency}`}
              label="Tarif per jam"
              value={values.hourlyRate}
              onChange={(hourlyRate) => set({ hourlyRate })}
              {...money}
            />
          )}
          <CurrencyInput
            key={`value-${values.currency}`}
            label={hourly ? "Perkiraan nilai proyek" : "Nilai proyek"}
            value={values.value}
            onChange={(value) => set({ value })}
            {...money}
          />
        </div>
        <div className="grid gap-4 @lg:grid-cols-2">
          <Input label="Mulai" type="date" value={values.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          <Input label="Tenggat" type="date" value={values.deadline} onChange={(e) => set({ deadline: e.target.value })} />
        </div>
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={saving}>
            Simpan proyek
          </Button>
        </div>
      </form>
    </Modal>
  );
}
