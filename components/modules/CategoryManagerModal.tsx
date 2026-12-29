"use client";

import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/ui/Modal";
import { Button, IconButton } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

interface CategoryManagerModalProps {
  categories: string[];
  setCategories: (cats: string[]) => void;
  isOpen: boolean;
  onClose: () => void;
}

export function CategoryManagerModal({ categories, setCategories, isOpen, onClose }: CategoryManagerModalProps) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const trimmed = name.trim();
  const duplicate = categories.some((c) => c.toLowerCase() === trimmed.toLowerCase());

  const save = async (next: string[], message: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/finance/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categories: next }),
      });
      if (!res.ok) throw new Error("save failed");
      setCategories(next);
      toast.success(message);
      return true;
    } catch {
      toast.error("Kategori belum tersimpan. Periksa koneksi, lalu coba lagi.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed || duplicate) return;
    if (await save([...categories, trimmed], `Kategori "${trimmed}" ditambahkan.`)) setName("");
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Kelola Kategori"
      description="Transaksi lama tetap memakai kategori yang dihapus di sini."
    >
      <form onSubmit={handleAdd} className="flex items-end gap-2">
        <Input
          label="Nama kategori baru"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={trimmed && duplicate ? "Kategori ini sudah ada." : undefined}
        />
        <Button type="submit" variant="outline" loading={saving} disabled={!trimmed || duplicate}>
          Tambah
        </Button>
      </form>

      {categories.length === 0 ? (
        <p className="py-8 text-center text-sm text-brand-muted">
          Belum ada kategori. Tambahkan satu supaya transaksi bisa dicatat.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-brand-border border-y border-brand-border">
          {categories.map((category) => (
            <li key={category} className="flex items-center justify-between gap-2 py-1 text-sm text-brand-text">
              <span className="min-w-0 break-words">{category}</span>
              <IconButton
                label={`Hapus kategori ${category}`}
                tone="danger"
                disabled={saving}
                onClick={() => save(categories.filter((c) => c !== category), `Kategori "${category}" dihapus.`)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
