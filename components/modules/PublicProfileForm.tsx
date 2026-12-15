"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ExternalLink, Save } from "lucide-react";
import { toast } from "sonner";

type ProfileFormState = {
  displayName: string;
  bio: string;
  email: string;
  website: string;
};

const EMPTY_PROFILE: ProfileFormState = {
  displayName: "",
  bio: "",
  email: "",
  website: "",
};

export function PublicProfileForm() {
  const [form, setForm] = useState<ProfileFormState>(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/settings/profile")
      .then((res) => (res.ok ? res.json() : EMPTY_PROFILE))
      .then((data) => {
        if (active && data) {
          setForm({
            displayName: data.displayName ?? "",
            bio: data.bio ?? "",
            email: data.email ?? "",
            website: data.website ?? "",
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/settings/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = payload.error || "Gagal menyimpan profil publik.";
        setError(message);
        toast.error(message);
        return;
      }
      setForm(payload);
      toast.success("Profil publik berhasil disimpan.");
    } catch {
      const message = "Terjadi kesalahan jaringan saat menyimpan profil publik.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Profil Portofolio Publik"
        subtitle="Ditampilkan di halaman publik /portfolio (terpisah dari kredensial admin)"
        action={
          <Link
            href="/portfolio"
            target="_blank"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-primary hover:underline"
          >
            Lihat /portfolio <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        }
      />

      {loading ? (
        <p className="text-xs text-brand-muted">Memuat profil publik...</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Nama Tampilan"
              placeholder="Contoh: Nama Anda atau Studio"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              maxLength={120}
            />
            <Input
              label="Email Kontak Publik (Opsional)"
              type="email"
              placeholder="halo@domainanda.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>

          <Input
            label="Situs Web / Tautan Utama (Opsional)"
            type="url"
            placeholder="https://domainanda.com"
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
          />

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-brand-muted">
              Bio Singkat (Opsional)
            </label>
            <textarea
              rows={3}
              maxLength={2000}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              placeholder="Ceritakan fokus layanan atau keahlian utama Anda."
              className="w-full rounded-lg border border-brand-border bg-brand-surface px-3 py-2 text-sm text-brand-text focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            <p className="text-xs text-brand-muted">
              Kosongkan semua kolom untuk menyembunyikan profil publik.
            </p>
            <Button type="submit" disabled={saving}>
              <Save className="w-4 h-4 mr-1.5" />
              {saving ? "Menyimpan..." : "Simpan Profil"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
