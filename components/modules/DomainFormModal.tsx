"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { FormError } from "@/components/ui/FormError";
import { Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { errorText, sendJson } from "@/lib/client/api";
import { fetchJsonCached } from "@/lib/client/queryCache";
import type { RegistrarItem } from "@/lib/constants/registrars";
import { wibDate } from "@/lib/dates";
import type { ProjectData } from "@/lib/db/store";

export interface EditableDomain {
  id: string;
  name: string;
  registrar?: string | null;
  expiresAt?: string | null;
  projectId?: string | null;
}

export function DomainFormModal({
  domain,
  registrars,
  onClose,
  onSaved,
}: {
  domain?: EditableDomain;
  registrars: RegistrarItem[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [projects, setProjects] = useState<ProjectData[]>([]);
  const [name, setName] = useState(domain?.name ?? "");
  const [registrar, setRegistrar] = useState(domain?.registrar ?? "");
  const [expiresAt, setExpiresAt] = useState(domain?.expiresAt ? wibDate(domain.expiresAt) : "");
  const [projectId, setProjectId] = useState(domain?.projectId ?? "");
  const [busy, setBusy] = useState<"save" | "whois" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchJsonCached<ProjectData[]>("/api/projects?lite=1", true)
      .then(setProjects)
      .catch(() => setError("Daftar proyek gagal dimuat. Domain tetap bisa disimpan tanpa proyek."));
  }, []);

  const names = registrars.map((item) => item.name);
  if (registrar && !names.includes(registrar)) names.push(registrar);

  const lookup = async () => {
    setError("");
    if (!name.trim()) return setError("Isi nama domain dulu.");
    setBusy("whois");
    try {
      const found = await sendJson<{ matchedRegistrar?: string | null; expiresAt?: string | null }>("/api/domains/whois", "POST", {
        domainName: name.trim(),
      });
      if (found.matchedRegistrar) setRegistrar(found.matchedRegistrar);
      if (found.expiresAt) setExpiresAt(wibDate(found.expiresAt));
      if (!found.matchedRegistrar && !found.expiresAt) setError("WHOIS tidak memberi data untuk domain ini. Isi manual.");
    } catch (cause) {
      setError(errorText(cause, "WHOIS tidak bisa dihubungi. Isi manual atau coba lagi."));
    } finally {
      setBusy(null);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy("save");
    try {
      const body = { registrar: registrar || null, expiresAt: expiresAt || null, projectId: projectId || null };
      if (domain) await sendJson(`/api/domains/${domain.id}`, "PUT", body);
      else await sendJson("/api/domains", "POST", { name: name.trim(), ...body });
      toast.success(domain ? `${domain.name} diperbarui.` : `${name} ditambahkan ke Cloudflare.`);
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorText(cause, "Domain belum tersimpan. Periksa koneksi, lalu coba lagi."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={domain ? `Ubah ${domain.name}` : "Tambah domain"}
      description={domain ? undefined : "Domain ini juga dibuat sebagai zona baru di akun Cloudflare Anda."}
    >
      <form onSubmit={save} className="space-y-4">
        <FormError message={error} />
        {!domain && (
          <Input
            label="Nama domain"
            hint="Tanpa https:// dan tanpa www."
            required
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
        <div className="grid gap-4 @md:grid-cols-2">
          <Select
            label="Registrar"
            value={registrar}
            onChange={(e) => setRegistrar(e.target.value)}
            options={[{ value: "", label: "Belum diisi" }, ...names.map((value) => ({ value, label: value }))]}
          />
          <Input label="Berakhir pada" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
        </div>
        <Button type="button" variant="outline" size="sm" loading={busy === "whois"} disabled={busy !== null} onClick={lookup}>
          Isi dari WHOIS
        </Button>
        <Select
          label="Proyek (opsional)"
          hint="Diperlukan kalau perpanjangan domain ditagihkan ke klien."
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          options={[
            { value: "", label: "Tidak terkait proyek" },
            ...projects.map((project) => ({ value: project.id, label: `${project.name} (${project.clientName})` })),
          ]}
        />
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" loading={busy === "save"} disabled={busy !== null}>
            Simpan domain
          </Button>
        </div>
      </form>
    </Modal>
  );
}
