"use client";

import React, { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { buildReportPdfBytes, ReportTransactionRow } from "@/lib/services/finance/reportExport";

interface ExportReportPDFButtonProps {
  currency?: string;
  periodLabel: string;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netProfit: number;
  };
  transactions: ReportTransactionRow[];
}

export function ExportReportPDFButton({
  currency = "IDR",
  periodLabel,
  summary,
  transactions,
}: ExportReportPDFButtonProps) {
  const [exporting, setExporting] = useState(false);

  const handleExport = () => {
    setExporting(true);
    try {
      const bytes = buildReportPdfBytes({
        title: "Laporan Keuangan",
        periodLabel,
        currency,
        totalIncome: summary.totalIncome,
        totalExpense: summary.totalExpense,
        netProfit: summary.netProfit,
        transactions,
      });
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Laporan_Keuangan_${currency}_${Date.now()}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
    } finally {
      setTimeout(() => setExporting(false), 300);
    }
  };

  return (
    <button
      onClick={handleExport}
      disabled={exporting}
      className={`flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 bg-brand-surface text-brand-text rounded-full font-medium text-xs sm:text-sm hover:bg-brand-bg/80 active:scale-95 transition-all border border-brand-border shadow-xs ${exporting ? "opacity-50 cursor-wait" : ""}`}
    >
      {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
      <span>{exporting ? "Mengekspor..." : "Export PDF"}</span>
    </button>
  );
}
