"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Sheet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { downloadReportPdf } from "@/lib/client/pdf";
import { wibDate } from "@/lib/dates";
import { PERIOD_OPTIONS, isDateRange, type PeriodKey } from "@/lib/services/finance/period";
import { buildReportCsv } from "@/lib/services/finance/reportExport";
import type { ReportPdfInput } from "@/lib/services/finance/reportPdf";

interface FinanceToolbarProps {
  period: { key: PeriodKey; from: string; to: string };
  report: ReportPdfInput;
}

export function FinanceToolbar({ period, report }: FinanceToolbarProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [exporting, setExporting] = useState(false);
  const [choosingDates, setChoosingDates] = useState(period.key === "custom");
  const [from, setFrom] = useState(period.from || `${wibDate().slice(0, 8)}01`);
  const [to, setTo] = useState(period.to || wibDate());
  const [dateError, setDateError] = useState("");

  const navigate = (next: Record<string, string>) => {
    const current: Record<string, string> = period.key === "custom" ? { ...period, period: period.key } : { period: period.key };
    const { period: key, from: start, to: end } = { ...current, ...next };
    const query = new URLSearchParams({ period: key, currency: next.currency ?? report.currency });
    if (key === "custom") {
      query.set("from", start);
      query.set("to", end);
    }
    startTransition(() => router.push(`/finance?${query}`));
  };

  const choosePeriod = (key: string) => {
    setChoosingDates(key === "custom");
    if (key !== "custom") navigate({ period: key });
  };

  const applyDates = (event: React.FormEvent) => {
    event.preventDefault();
    if (!isDateRange(from, to)) {
      setDateError(from && to && from > to ? "Tanggal akhir harus sama dengan atau setelah tanggal awal." : "Isi kedua tanggal dengan benar.");
      return;
    }
    setDateError("");
    navigate({ period: "custom", from, to });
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
        wrapperClassName="min-w-0 flex-[1.4] @2xl:max-w-44"
        value={choosingDates ? "custom" : period.key}
        disabled={pending}
        onChange={(e) => choosePeriod(e.target.value)}
        options={[...PERIOD_OPTIONS]}
      />
      <Select
        label="Mata uang"
        controlSize="sm"
        wrapperClassName="min-w-0 flex-1 @2xl:max-w-44"
        value={report.currency}
        disabled={pending}
        onChange={(e) => navigate({ currency: e.target.value })}
        options={[
          { value: "IDR", label: "Rupiah" },
          { value: "USD", label: "Dolar AS" },
        ]}
      />
      <div className="order-last flex w-full gap-2 @2xl:order-none @2xl:ml-auto @2xl:w-auto">
        <Button size="sm" variant="outline" className="flex-1" icon={<Sheet className="h-4 w-4" />} onClick={exportCsv}>
          Unduh CSV
        </Button>
        <Button size="sm" variant="outline" className="flex-1" loading={exporting} icon={<FileText className="h-4 w-4" />} onClick={exportPdf}>
          Unduh laporan PDF
        </Button>
      </div>
      {choosingDates && (
        <form onSubmit={applyDates} noValidate className="grid w-full grid-cols-2 items-start gap-3 @2xl:flex">
          <div className="min-w-0 @2xl:w-44">
            <Input label="Dari tanggal" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="min-w-0 @2xl:w-44">
            <Input label="Sampai tanggal" type="date" value={to} error={dateError} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Button type="submit" variant="outline" loading={pending} className="col-span-2 @2xl:mt-[1.625rem]">
            Tampilkan periode
          </Button>
        </form>
      )}
    </div>
  );
}
