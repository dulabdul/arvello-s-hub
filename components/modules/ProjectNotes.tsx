"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { errorText, sendJson } from "@/lib/client/api";
import { formatDate } from "@/lib/dates";

export function ProjectNotes({ projectId, notes }: { projectId: string; notes: { id: string; message: string; createdAt: Date }[] }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await sendJson(`/api/projects/${projectId}/activities`, "POST", { message });
      setMessage("");
      router.refresh();
    } catch (error) {
      toast.error(errorText(error, "Catatan belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="catatan">
      <h2 id="catatan" className="mb-3 font-serif text-xl font-bold text-brand-text">Catatan</h2>
      <form onSubmit={add} className="space-y-3">
        <Textarea label="Hasil diskusi atau keputusan" required rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
        <Button type="submit" variant="outline" size="sm" loading={saving}>
          Simpan catatan
        </Button>
      </form>
      <ul className="mt-4 space-y-3">
        {notes.map((note) => (
          <li key={note.id} className="text-sm">
            <p className="whitespace-pre-wrap break-words text-brand-text">{note.message}</p>
            <p className="text-brand-muted">{formatDate(note.createdAt)}</p>
          </li>
        ))}
        {notes.length === 0 && <li className="text-sm text-brand-muted">Belum ada catatan. Perubahan status juga tercatat di sini.</li>}
      </ul>
    </section>
  );
}
