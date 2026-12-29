"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LineItemsEditor } from "@/components/modules/LineItemsEditor";
import { newLineItem, type LineItem } from "@/components/modules/lineItem";
import { Button, LinkButton } from "@/components/ui/Button";
import { CurrencyInput, Input, Select } from "@/components/ui/Input";
import { FormError } from "@/components/ui/FormError";
import { Modal } from "@/components/ui/Modal";
import { addDays, wibDate } from "@/lib/dates";
import type { ClientData, InvoiceData, ProjectData } from "@/lib/db/store";
import { calculateTotal, formatCurrency } from "@/lib/services/invoice/calculator";
import { itemsTotal } from "@/lib/services/proposal/content";

interface InvoiceFormModalProps {
  /** When set, the form edits this draft instead of creating an invoice. */
  draft?: InvoiceData | null;
  clients: ClientData[];
  projects: ProjectData[];
  dueDays: number;
  initialClientId?: string;
  initialProjectId?: string;
  onClose: () => void;
  onSaved: () => void;
}

function projectItem(project?: ProjectData): LineItem {
  return newLineItem(project ? { description: project.name, rate: project.value } : {});
}

export function InvoiceFormModal({
  draft,
  clients,
  projects,
  dueDays,
  initialClientId,
  initialProjectId,
  onClose,
  onSaved,
}: InvoiceFormModalProps) {
  const firstProject = initialProjectId
    ? projects.find((project) => project.id === initialProjectId)
    : projects.find((project) => project.clientId === initialClientId);
  const [clientId, setClientId] = useState(draft?.clientId ?? initialClientId ?? firstProject?.clientId ?? "");
  const [projectId, setProjectId] = useState(draft?.projectId ?? firstProject?.id ?? "");
  const [dueDate, setDueDate] = useState(draft?.dueDate ?? addDays(wibDate(), dueDays));
  const [items, setItems] = useState<LineItem[]>(draft?.items ?? [projectItem(firstProject)]);
  const [taxRate, setTaxRate] = useState(draft?.subtotal ? (draft.tax / draft.subtotal) * 100 : 0);
  const [discount, setDiscount] = useState(draft?.discount ?? 0);
  const [saving, setSaving] = useState<"DRAFT" | "UNPAID" | null>(null);
  const [error, setError] = useState("");

  const project = projects.find((item) => item.id === projectId);
  const currency = draft?.currency ?? project?.currency ?? "IDR";
  const clientProjects = projects.filter((item) => item.clientId === clientId);
  const subtotal = itemsTotal(items);
  const tax = currency === "IDR" ? Math.round((subtotal * taxRate) / 100) : Math.round(subtotal * taxRate) / 100;
  const total = calculateTotal(subtotal, tax, discount);

  const pickProject = (id: string) => {
    setProjectId(id);
    const next = projects.find((item) => item.id === id);
    // Only the untouched first row follows the project, so typed items are never overwritten.
    const pristine = items.length === 1 && projects.some((item) => item.name === items[0].description);
    if (pristine || (items.length === 1 && !items[0].description)) setItems([projectItem(next)]);
  };

  const save = async (status: "DRAFT" | "UNPAID") => {
    setError("");
    if (!clientId || !projectId) return setError("Pilih klien dan proyek dulu.");
    setSaving(status);
    try {
      const res = await fetch(draft ? `/api/invoices/${draft.id}` : "/api/invoices", {
        method: draft ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(draft ? {} : { clientId, projectId, currency }),
          status,
          dueDate,
          items,
          tax,
          discount,
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error);
      toast.success(status === "DRAFT" ? "Draf invoice tersimpan." : "Invoice diterbitkan.");
      onSaved();
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error && !(cause instanceof TypeError) && cause.message
          ? cause.message
          : "Periksa koneksi dan muat ulang daftar invoice sebelum membuat tagihan lagi.",
      );
    } finally {
      setSaving(null);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={draft ? `Ubah draf ${draft.number}` : "Buat invoice"}
      description={draft ? `${draft.clientName}, ${draft.projectName}` : undefined}
      maxWidth="xl"
    >
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          void save("UNPAID");
        }}
      >
        <FormError message={error} />
        <div className="grid gap-4 @xl:grid-cols-3">
          {!draft && (
            <>
              <Select
                label="Klien"
                required
                value={clientId}
                onChange={(e) => {
                  setClientId(e.target.value);
                  pickProject(projects.find((item) => item.clientId === e.target.value)?.id ?? "");
                }}
                options={[
                  { value: "", label: "Pilih klien", disabled: true },
                  ...clients.map((client) => ({
                    value: client.id,
                    label: client.company ? `${client.name} (${client.company})` : client.name,
                  })),
                ]}
              />
              <Select
                label="Proyek"
                required
                disabled={!clientId || clientProjects.length === 0}
                value={projectId}
                onChange={(e) => pickProject(e.target.value)}
                options={
                  clientProjects.length
                    ? clientProjects.map((item) => ({ value: item.id, label: item.name }))
                    : [{ value: "", label: clientId ? "Klien ini belum punya proyek" : "Pilih klien dulu" }]
                }
              />
            </>
          )}
          <Input label="Jatuh tempo" type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        {!draft && clientId && clientProjects.length === 0 && (
          <LinkButton href={`/projects?action=new&clientId=${clientId}`} variant="outline" size="sm">
            Buat proyek untuk klien ini
          </LinkButton>
        )}

        <LineItemsEditor items={items} currency={currency} onChange={setItems} />

        <div className="grid items-end gap-4 border-t border-brand-border pt-5 @xl:grid-cols-[8rem_12rem_minmax(0,1fr)]">
          <Input
            label="Pajak (%)"
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="any"
            value={taxRate || ""}
            onChange={(e) => setTaxRate(Number(e.target.value))}
          />
          <CurrencyInput
            key={currency}
            label="Diskon"
            prefix={currency === "USD" ? "$" : "Rp"}
            allowDecimal={currency === "USD"}
            value={discount}
            onChange={setDiscount}
          />
          <p className="flex items-baseline justify-between gap-4 text-brand-text @xl:justify-end">
            <span className="text-sm text-brand-muted">Total</span>
            <span className="text-2xl font-bold tabular-nums">{formatCurrency(total, currency)}</span>
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" loading={saving === "DRAFT"} disabled={saving !== null} onClick={() => save("DRAFT")}>
            Simpan sebagai draf
          </Button>
          <Button type="submit" loading={saving === "UNPAID"} disabled={saving !== null}>
            Terbitkan invoice
          </Button>
        </div>
      </form>
    </Modal>
  );
}
