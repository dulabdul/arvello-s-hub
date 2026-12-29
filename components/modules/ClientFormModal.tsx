"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import { invalidateCache } from "@/lib/client/queryCache";

export interface EditableClient {
  id: string;
  name: string;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  leadSource?: string | null;
  notes?: string | null;
}

export function ClientFormModal({ client, onClose, onSaved }: { client?: EditableClient; onClose: () => void; onSaved: () => void }) {
  const [values, setValues] = useState({
    name: client?.name ?? "",
    company: client?.company ?? "",
    email: client?.email ?? "",
    phone: client?.phone ?? "",
    leadSource: client?.leadSource ?? "",
    notes: client?.notes ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const field = (name: keyof typeof values) => ({
    value: values[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((current) => ({ ...current, [name]: event.target.value })),
  });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      await sendJson(client ? `/api/clients/${client.id}` : "/api/clients", client ? "PUT" : "POST", values);
      invalidateCache("/api/");
      toast.success(client ? "Data klien diperbarui." : `${values.name} ditambahkan.`);
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorText(cause, "Klien belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={client ? "Ubah klien" : "Klien baru"}>
      <form onSubmit={save} className="space-y-4">
        <FormError message={error} />
        <Input label="Nama kontak" required autoComplete="off" {...field("name")} />
        <Input label="Perusahaan (opsional)" autoComplete="off" {...field("company")} />
        <div className="grid gap-4 @md:grid-cols-2">
          <Input label="Nomor WhatsApp" type="tel" autoComplete="off" hint="Dipakai untuk mengirim proposal dan pengingat." {...field("phone")} />
          <Input label="Email (opsional)" type="email" autoComplete="off" {...field("email")} />
        </div>
        <Input label="Kenal dari mana (opsional)" autoComplete="off" {...field("leadSource")} />
        <Textarea label="Catatan (opsional)" rows={3} {...field("notes")} />
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={saving}>
            Simpan klien
          </Button>
        </div>
      </form>
    </Modal>
  );
}
