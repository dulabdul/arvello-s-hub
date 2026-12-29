"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import { DEFAULT_REGISTRARS, type RegistrarItem } from "@/lib/constants/registrars";

export function RegistrarManagerModal({
  registrars,
  onChange,
  onClose,
}: {
  registrars: RegistrarItem[];
  onChange: (items: RegistrarItem[]) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState("#0047ab");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async (items: RegistrarItem[]) => {
    setSaving(true);
    try {
      await sendJson("/api/domains/registrars", "POST", { registrars: items });
      onChange(items);
      return true;
    } catch (cause) {
      toast.error(errorText(cause, "Daftar registrar belum tersimpan. Coba lagi."));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (registrars.some((item) => item.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`${trimmed} sudah ada di daftar.`);
      return;
    }
    setError("");
    if (await save([...registrars, { id: `reg-${crypto.randomUUID()}`, name: trimmed, color }])) setName("");
  };

  return (
    <Modal isOpen onClose={onClose} title="Kelola registrar" description="Tempat domain dibeli. Warnanya menandai registrar di daftar domain.">
      <form onSubmit={add} className="flex items-end gap-2">
        <Input label="Registrar baru" required value={name} error={error} onChange={(e) => setName(e.target.value)} />
        <label className="shrink-0 text-sm font-medium text-brand-text">
          <span className="mb-1.5 block">Warna</span>
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-11 w-12 cursor-pointer rounded-lg border border-brand-border bg-brand-surface p-1"
          />
        </label>
        <Button type="submit" loading={saving}>
          Tambah
        </Button>
      </form>
      <ul className="mt-4 divide-y divide-brand-border border-y border-brand-border">
        {registrars.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-1 text-sm text-brand-text">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ background: item.color }} />
            <span className="min-w-0 flex-1 break-words">{item.name}</span>
            <IconButton
              label={`Hapus ${item.name}`}
              tone="danger"
              disabled={saving || registrars.length === 1}
              onClick={() => void save(registrars.filter((other) => other.id !== item.id))}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" size="sm" className="mt-3" disabled={saving} onClick={() => void save(DEFAULT_REGISTRARS)}>
        Kembalikan daftar bawaan
      </Button>
    </Modal>
  );
}
