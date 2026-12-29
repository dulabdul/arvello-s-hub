"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Sheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { downloadReportPdf } from "@/lib/client/pdf";
import { wibDate } from "@/lib/dates";
import { buildReportCsv } from "@/lib/services/finance/reportExport";
import type { ReportPdfInput } from "@/lib/services/finance/reportPdf";

export function FinanceToolbar({ period, report }: { period: string; report: ReportPdfInput }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exporting, setExporting] = useState(false);

  const navigate = (next: { period?: string; currency?: string }) => {
    const query = new URLSearchParams({ period, currency: report.currency, ...next });
    startTransition(() => router.push(`/finance?${query}`));
  };

  const exportPdf = async () => {
    setExporting(true);
    try {
      await downloadReportPdf(report);
    } catch {
      toast.error("Laporan PDF gagal dibuat. Coba lagi.");
    } finally {
      setExporting(false);
    }
  };

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([buildReportCsv(report)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan_Keuangan_${report.currency}_${wibDate()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="flex flex-wrap items-end gap-3" aria-busy={pending}>
      <Select
        label="Periode"
        controlSize="sm"
        wrapperClassName="min-w-0 flex-1 basis-36 @2xl:max-w-44"
        value={period}
        disabled={pending}
        onChange={(e) => navigate({ period: e.target.value })}
        options={[
          { value: "all", label: "Semua waktu" },
          { value: "this_month", label: "Bulan ini" },
          { value: "this_year", label: "Tahun ini" },
        ]}
      />
      <Select
        label="Mata uang"
        controlSize="sm"
        wrapperClassName="min-w-0 flex-1 basis-36 @2xl:max-w-44"
        value={report.currency}
        disabled={pending}
        onChange={(e) => navigate({ currency: e.target.value })}
        options={[
          { value: "IDR", label: "Rupiah (IDR)" },
          { value: "USD", label: "Dolar AS (USD)" },
        ]}
      />
      <div className="flex w-full gap-2 @2xl:ml-auto @2xl:w-auto">
        <Button size="sm" variant="outline" className="flex-1" icon={<Sheet className="h-4 w-4" />} onClick={exportCsv}>
          Unduh CSV
        </Button>
        <Button size="sm" variant="outline" className="flex-1" loading={exporting} icon={<FileText className="h-4 w-4" />} onClick={exportPdf}>
          Unduh laporan PDF
        </Button>
      </div>
    </div>
  );
}
