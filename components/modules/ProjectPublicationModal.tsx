"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import type { ProjectStatus } from "@/types/status";
import { PublicProjectView } from "./PublicProjectView";

export interface PublishableProject {
  id: string;
  name: string;
  status: ProjectStatus;
  isPublished?: boolean;
  publicSummary?: string | null;
  stack?: string[];
  caseStudy?: string | null;
  demoUrl?: string | null;
  repoUrl?: string | null;
}

export function ProjectPublicationModal({
  project,
  onClose,
  onSaved,
}: {
  project: PublishableProject;
  onClose: () => void;
  onSaved: () => void;
}) {
  const canPublish = project.status === "COMPLETED";
  const [values, setValues] = useState({
    isPublished: canPublish && Boolean(project.isPublished),
    publicSummary: project.publicSummary ?? "",
    stackText: (project.stack ?? []).join(", "),
    caseStudy: project.caseStudy ?? "",
    demoUrl: project.demoUrl ?? "",
    repoUrl: project.repoUrl ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<typeof values>) => setValues((current) => ({ ...current, ...patch }));
  const stack = values.stackText.split(",").map((item) => item.trim()).filter(Boolean);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { isPublished, publicSummary, caseStudy, demoUrl, repoUrl } = values;
      await sendJson(`/api/projects/${project.id}/publication`, "PUT", {
        isPublished,
        publicSummary,
        stack,
        caseStudy,
        demoUrl,
        repoUrl,
      });
      toast.success(values.isPublished ? "Proyek tampil di portofolio." : "Tersimpan. Proyek belum tampil di portofolio.");
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorText(cause, "Portofolio belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Atur portofolio" description={project.name} maxWidth="lg">
      <form onSubmit={save} className="space-y-4">
        <FormError message={error} />
        <label className={`flex min-h-11 items-start gap-3 ${canPublish ? "cursor-pointer" : "cursor-not-allowed"}`}>
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-brand-primary"
            checked={values.isPublished}
            disabled={!canPublish}
            onChange={(e) => set({ isPublished: e.target.checked })}
          />
          <span>
            <span className="block font-medium text-brand-text">Tampilkan di halaman portofolio</span>
            <span className="block text-sm text-brand-muted">
              {canPublish
                ? "Pengunjung hanya melihat isian di bawah. Nilai proyek dan data klien tidak ditampilkan."
                : "Ubah status proyek menjadi Selesai supaya bisa ditampilkan."}
            </span>
          </span>
        </label>
        <Textarea
          label="Ringkasan"
          rows={3}
          maxLength={1000}
          value={values.publicSummary}
          onChange={(e) => set({ publicSummary: e.target.value })}
        />
        <Input label="Teknologi" hint="Pisahkan dengan koma." value={values.stackText} onChange={(e) => set({ stackText: e.target.value })} />
        <Textarea
          label="Studi kasus (opsional)"
          rows={5}
          maxLength={10000}
          value={values.caseStudy}
          onChange={(e) => set({ caseStudy: e.target.value })}
        />
        <div className="grid gap-4 @lg:grid-cols-2">
          <Input label="Tautan situs (opsional)" type="url" value={values.demoUrl} onChange={(e) => set({ demoUrl: e.target.value })} />
          <Input label="Tautan kode (opsional)" type="url" value={values.repoUrl} onChange={(e) => set({ repoUrl: e.target.value })} />
        </div>
        <section aria-labelledby="pratinjau" className="border-t border-brand-border pt-4">
          <h3 id="pratinjau" className="mb-2 text-sm text-brand-muted">Yang dilihat pengunjung</h3>
          <PublicProjectView
            project={{
              name: project.name,
              publicSummary: values.publicSummary || null,
              stack,
              caseStudy: values.caseStudy || null,
              demoUrl: values.demoUrl || null,
              repoUrl: values.repoUrl || null,
            }}
          />
        </section>
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={saving}>
            Simpan portofolio
          </Button>
        </div>
      </form>
    </Modal>
  );
}
