"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Topbar } from "@/components/modules/Topbar";
import { LineItemsEditor } from "@/components/modules/LineItemsEditor";
import { newLineItem, type LineItem } from "@/components/modules/lineItem";
import { ShareProposalModal, type SharedProposal } from "@/components/modules/ShareProposalModal";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import type { ClientData } from "@/lib/db/store";
import { itemsTotal } from "@/lib/services/proposal/content";
import { formatCurrency } from "@/lib/services/invoice/calculator";

const NEW_CLIENT = "";

export interface ProposalFormValues {
  id?: string;
  title: string;
  clientId: string;
  prospectName: string;
  prospectEmail: string;
  currency: "IDR" | "USD";
  sections: { id: string; title: string; body: string }[];
  items: LineItem[];
}

const BLANK: ProposalFormValues = {
  title: "",
  clientId: NEW_CLIENT,
  prospectName: "",
  prospectEmail: "",
  currency: "IDR",
  sections: [
    { id: "tujuan", title: "Tujuan proyek", body: "" },
    { id: "lingkup", title: "Ruang lingkup", body: "" },
    { id: "jadwal", title: "Jadwal", body: "" },
  ],
  items: [newLineItem({ id: "awal" })],
};

export function ProposalForm({ initial = BLANK, clientId }: { initial?: ProposalFormValues; clientId?: string }) {
  const router = useRouter();
  const [values, setValues] = useState({ ...initial, clientId: clientId ?? initial.clientId });
  const [clients, setClients] = useState<ClientData[]>([]);
  const [saving, setSaving] = useState<"DRAFT" | "SENT" | null>(null);
  const [shared, setShared] = useState<SharedProposal | null>(null);
  const [errors, setErrors] = useState<{ title?: string; client?: string }>({});
  const set = (patch: Partial<ProposalFormValues>) => setValues((current) => ({ ...current, ...patch }));

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/clients", { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then(setClients)
      .catch(() => {
        if (!controller.signal.aborted) toast.error("Daftar klien gagal dimuat. Muat ulang halaman untuk memilih klien.");
      });
    return () => controller.abort();
  }, []);

  const total = itemsTotal(values.items);
  const clientOptions = useMemo(
    () => [
      { value: NEW_CLIENT, label: "Calon klien baru" },
      ...clients.map((client) => ({
        value: client.id,
        label: client.company ? `${client.name} (${client.company})` : client.name,
      })),
    ],
    [clients],
  );

  const updateSection = (id: string, patch: { title?: string; body?: string }) =>
    set({ sections: values.sections.map((section) => (section.id === id ? { ...section, ...patch } : section)) });

  const save = async (status: "DRAFT" | "SENT") => {
    const nextErrors = {
      title: values.title.trim() ? undefined : "Isi judul proposal.",
      client:
        status === "SENT" && !values.clientId && !values.prospectName.trim()
          ? "Isi nama calon klien sebelum mengirim."
          : undefined,
    };
    setErrors(nextErrors);
    if (nextErrors.title || nextErrors.client) {
      toast.error(nextErrors.title ?? nextErrors.client);
      return;
    }

    setSaving(status);
    try {
      const res = await fetch(values.id ? `/api/proposals/${values.id}` : "/api/proposals", {
        method: values.id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: values.title,
          clientId: values.clientId || null,
          prospectName: values.clientId ? null : values.prospectName,
          prospectEmail: values.clientId ? null : values.prospectEmail,
          currency: values.currency,
          content: values.sections
            .filter((section) => section.title.trim() || section.body.trim())
            .map(({ title, body }) => ({ title, body })),
          items: values.items
            .filter((item) => item.description.trim())
            .map(({ description, quantity, rate }) => ({ description, quantity, rate })),
          total,
          ...(status === "SENT" || !values.id ? { status } : {}),
        }),
      });
      const saved = await res.json().catch(() => null);
      if (!res.ok) throw new Error(saved?.error);
      if (status === "DRAFT") {
        toast.success("Draf proposal tersimpan.");
        router.push("/proposals");
        return;
      }
      const client = clients.find((item) => item.id === values.clientId);
      set({ id: saved.id });
      setShared({
        id: saved.id,
        token: saved.token,
        title: saved.title,
        clientName: client?.name ?? values.prospectName,
        phone: client?.phone,
        expiresAt: saved.expiresAt,
      });
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "Proposal belum tersimpan. Periksa koneksi, lalu coba lagi.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title={initial.id ? "Ubah proposal" : "Proposal baru"}
        back={{ href: "/proposals", label: "Kembali ke daftar proposal" }}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save("SENT");
        }}
        noValidate
        className="mx-auto w-full max-w-4xl flex-1 space-y-10 px-4 py-6 @lg:px-6 @lg:py-8"
      >
        <section aria-labelledby="bagian-klien" className="space-y-4">
          <h2 id="bagian-klien" className="font-serif text-xl font-bold text-brand-text">Untuk siapa</h2>
          <Input
            label="Judul proposal"
            required
            value={values.title}
            error={errors.title}
            onChange={(e) => set({ title: e.target.value })}
          />
          <Select
            label="Klien"
            value={values.clientId}
            onChange={(e) => set({ clientId: e.target.value })}
            options={clientOptions}
          />
          {!values.clientId && (
            <div className="grid gap-4 @xl:grid-cols-2">
              <Input
                label="Nama calon klien"
                value={values.prospectName}
                error={errors.client}
                onChange={(e) => set({ prospectName: e.target.value })}
              />
              <Input
                label="Email calon klien (opsional)"
                type="email"
                value={values.prospectEmail}
                onChange={(e) => set({ prospectEmail: e.target.value })}
              />
            </div>
          )}
        </section>

        <section aria-labelledby="bagian-isi" className="space-y-6">
          <h2 id="bagian-isi" className="font-serif text-xl font-bold text-brand-text">Isi proposal</h2>
          {values.sections.map((section, index) => (
            <div key={section.id} className="space-y-3">
              <div className="flex items-end gap-2">
                <Input
                  label={`Judul bagian ${index + 1}`}
                  value={section.title}
                  onChange={(e) => updateSection(section.id, { title: e.target.value })}
                />
                <IconButton
                  label={`Hapus bagian ${index + 1}`}
                  tone="danger"
                  className="md:h-11 md:w-11"
                  onClick={() => set({ sections: values.sections.filter((item) => item.id !== section.id) })}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </IconButton>
              </div>
              <Textarea
                label={`Isi bagian ${index + 1}`}
                rows={5}
                value={section.body}
                onChange={(e) => updateSection(section.id, { body: e.target.value })}
              />
            </div>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => set({ sections: [...values.sections, { id: `${Date.now()}`, title: "", body: "" }] })}
          >
            Tambah bagian
          </Button>
        </section>

        <section aria-labelledby="bagian-biaya" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="bagian-biaya" className="font-serif text-xl font-bold text-brand-text">Biaya</h2>
            <Select
              label="Mata uang"
              wrapperClassName="max-w-44"
              value={values.currency}
              onChange={(e) => set({ currency: e.target.value as "IDR" | "USD" })}
              options={[
                { value: "IDR", label: "Rupiah (IDR)" },
                { value: "USD", label: "Dolar AS (USD)" },
              ]}
            />
          </div>
          <LineItemsEditor items={values.items} currency={values.currency} onChange={(items) => set({ items })} />
          <p className="flex items-baseline justify-between border-t border-brand-border pt-4 text-brand-text">
            <span className="text-sm text-brand-muted">Total</span>
            <span className="text-2xl font-bold tabular-nums">{formatCurrency(total, values.currency)}</span>
          </p>
        </section>

        <div className="flex flex-col-reverse gap-2.5 border-t border-brand-border pt-6 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" loading={saving === "DRAFT"} disabled={saving !== null} onClick={() => save("DRAFT")}>
            {initial.id ? "Simpan perubahan" : "Simpan sebagai draf"}
          </Button>
          <Button type="submit" loading={saving === "SENT"} disabled={saving !== null}>
            Simpan dan buat tautan
          </Button>
        </div>
      </form>

      <ShareProposalModal proposal={shared} onClose={() => router.push("/proposals")} />
    </div>
  );
}
