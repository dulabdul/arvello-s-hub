"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { Input, Textarea } from "@/components/ui/Input";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { errorText, sendJson } from "@/lib/client/api";

interface PublicProfile {
  displayName: string;
  bio: string;
  email: string;
  website: string;
}

const toForm = (data: Partial<Record<keyof PublicProfile, string | null>> | null): PublicProfile => ({
  displayName: data?.displayName ?? "",
  bio: data?.bio ?? "",
  email: data?.email ?? "",
  website: data?.website ?? "",
});

export function PublicProfileForm() {
  const [values, setValues] = useState<PublicProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/settings/profile", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setValues(toForm(await res.json()));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (failed) return <ErrorState title="Profil gagal dimuat" description="Periksa koneksi internet, lalu coba lagi." onRetry={load} />;
  if (!values) return <LoadingState label="Memuat profil..." />;
  const set = (patch: Partial<PublicProfile>) => setValues({ ...values, ...patch });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      setValues(toForm(await sendJson<PublicProfile>("/api/settings/profile", "PUT", values)));
      toast.success("Profil portofolio tersimpan.");
    } catch (cause) {
      setError(errorText(cause, "Belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <FormError message={error} />
      <div className="grid gap-4 @xl:grid-cols-2">
        <Input label="Nama yang ditampilkan" maxLength={120} value={values.displayName} onChange={(e) => set({ displayName: e.target.value })} />
        <Input label="Email kontak (opsional)" type="email" value={values.email} onChange={(e) => set({ email: e.target.value })} />
      </div>
      <Input
        label="Situs web (opsional)"
        type="url"
        hint="Awali dengan https://"
        value={values.website}
        onChange={(e) => set({ website: e.target.value })}
      />
      <Textarea label="Tentang Anda (opsional)" rows={4} maxLength={2000} value={values.bio} onChange={(e) => set({ bio: e.target.value })} />
      <Button type="submit" loading={saving}>
        Simpan profil
      </Button>
    </form>
  );
}
