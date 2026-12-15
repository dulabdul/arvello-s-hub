"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PublicProjectView } from "@/components/modules/PublicProjectView";
import { ProjectData } from "@/lib/db/store";
import { toast } from "sonner";

interface ProjectPublicationModalProps {
  project: ProjectData | null;
  onClose: () => void;
  onSaved: () => void;
}

export function ProjectPublicationModal({
  project,
  onClose,
  onSaved,
}: ProjectPublicationModalProps) {
  const [isPublished, setIsPublished] = useState(false);
  const [publicSummary, setPublicSummary] = useState("");
  const [stackText, setStackText] = useState("");
  const [caseStudy, setCaseStudy] = useState("");
  const [demoUrl, setDemoUrl] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!project) return;
    setIsPublished(Boolean(project.isPublished));
    setPublicSummary(project.publicSummary ?? "");
    setStackText((project.stack ?? []).join(", "));
    setCaseStudy(project.caseStudy ?? "");
    setDemoUrl(project.demoUrl ?? "");
    setRepoUrl(project.repoUrl ?? "");
    setError("");
  }, [project]);

  if (!project) return null;

  const parsedStack = stackText
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  const canPublish = project.status === "COMPLETED";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/projects/${project.id}/publication`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPublished: canPublish ? isPublished : false,
          publicSummary,
          stack: parsedStack,
          caseStudy,
          demoUrl,
          repoUrl,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = payload.error || "Gagal memperbarui publikasi proyek.";
        setError(message);
        toast.error(message);
        return;
      }
      toast.success(
        payload.isPublished
          ? "Proyek diterbitkan ke portofolio publik."
          : "Pengaturan publikasi disimpan (tidak ditampilkan di publik).",
      );
      onSaved();
      onClose();
    } catch {
      const message = "Terjadi kesalahan jaringan saat menyimpan publikasi.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={!!project}
      onClose={onClose}
      title={`Publikasi Portofolio: ${project.name}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <label className="flex items-start gap-3 p-3 rounded-lg border border-brand-border bg-brand-bg/40 cursor-pointer">
          <input
            type="checkbox"
            checked={canPublish && isPublished}
            disabled={!canPublish}
            onChange={(e) => setIsPublished(e.target.checked)}
            className="mt-1 rounded border-brand-border"
          />
          <div className="text-sm">
            <span className="font-medium text-brand-text block">
              Tampilkan di halaman publik /portfolio
            </span>
            <span className="text-xs text-brand-muted">
              {canPublish
                ? "Hanya kolom di bawah yang dikirim ke pengunjung. Nilai kontrak, deskripsi internal, dan kontak klien tidak ikut tampil."
                : "Hanya proyek berstatus Selesai (COMPLETED) yang dapat diterbitkan."}
            </span>
          </div>
        </label>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-brand-muted">
            Ringkasan Publik
          </label>
          <textarea
            rows={2}
            maxLength={1000}
            value={publicSummary}
            onChange={(e) => setPublicSummary(e.target.value)}
            placeholder="Ringkasan singkat hasil proyek untuk pengunjung."
            className="w-full rounded-lg border border-brand-border bg-brand-surface px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          />
        </div>

        <Input
          label="Teknologi / Stack (pisahkan dengan koma)"
          placeholder="Next.js, PostgreSQL, Tailwind CSS"
          value={stackText}
          onChange={(e) => setStackText(e.target.value)}
        />

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium text-brand-muted">
            Studi Kasus (Opsional)
          </label>
          <textarea
            rows={3}
            maxLength={10000}
            value={caseStudy}
            onChange={(e) => setCaseStudy(e.target.value)}
            placeholder="Tantangan, solusi, dan dampak proyek."
            className="w-full rounded-lg border border-brand-border bg-brand-surface px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="URL Demo (Opsional)"
            type="url"
            placeholder="https://demo.example.com"
            value={demoUrl}
            onChange={(e) => setDemoUrl(e.target.value)}
          />
          <Input
            label="URL Repository (Opsional)"
            type="url"
            placeholder="https://github.com/user/repo"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
          />
        </div>

        <div className="rounded-lg border border-brand-border p-4 bg-brand-bg/30">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-muted mb-2">
            Pratinjau Publik
          </p>
          <PublicProjectView
            project={{
              name: project.name,
              publicSummary: publicSummary || null,
              stack: parsedStack,
              caseStudy: caseStudy || null,
              demoUrl: demoUrl || null,
              repoUrl: repoUrl || null,
            }}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan Publikasi"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
