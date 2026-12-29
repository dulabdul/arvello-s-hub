"use client";

import { Download, FileJson, Sheet } from "lucide-react";
import { toast } from "sonner";
import { ActionMenu } from "@/components/ui/ActionMenu";

const ENTITY_LABEL = { clients: "klien", projects: "proyek", invoices: "invoice", transactions: "transaksi" };

export function DataExportMenu({ entity }: { entity: keyof typeof ENTITY_LABEL }) {
  const download = async (format: "csv" | "json") => {
    try {
      const res = await fetch(`/api/exports/${entity}?format=${format}`);
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${ENTITY_LABEL[entity]}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error(`Data ${ENTITY_LABEL[entity]} gagal diunduh. Coba lagi.`);
    }
  };

  return (
    <ActionMenu
      icon={Download}
      label={`Unduh data ${ENTITY_LABEL[entity]}`}
      items={[
        { label: "Unduh CSV", icon: Sheet, onSelect: () => void download("csv") },
        { label: "Unduh JSON", icon: FileJson, onSelect: () => void download("json") },
      ]}
    />
  );
}
