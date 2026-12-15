"use client";

import React, { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface DataExportMenuProps {
  entity: "clients" | "projects" | "invoices" | "transactions";
}

export function DataExportMenu({ entity }: DataExportMenuProps) {
  const [loading, setLoading] = useState<"csv" | "json" | null>(null);

  const triggerDownload = async (format: "csv" | "json") => {
    setLoading(format);
    try {
      const res = await fetch(`/api/exports/${entity}?format=${format}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || `Gagal mengunduh ${entity} (${format.toUpperCase()}).`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${entity}_${Date.now()}.${format}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Ekspor ${format.toUpperCase()} berhasil diunduh.`);
    } catch {
      toast.error("Terjadi kesalahan jaringan saat mengunduh data.");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => triggerDownload("csv")}
        disabled={loading !== null}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-border bg-brand-surface text-xs font-medium text-brand-text hover:bg-brand-bg/80 disabled:opacity-50"
      >
        {loading === "csv" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
        CSV
      </button>
      <button
        type="button"
        onClick={() => triggerDownload("json")}
        disabled={loading !== null}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-border bg-brand-surface text-xs font-medium text-brand-text hover:bg-brand-bg/80 disabled:opacity-50"
      >
        {loading === "json" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
        JSON
      </button>
    </div>
  );
}
