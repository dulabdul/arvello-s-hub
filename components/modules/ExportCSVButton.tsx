"use client";

import React, { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { buildReportCsv, ReportTransactionRow } from "@/lib/services/finance/reportExport";

interface ExportCSVButtonProps {
  currency?: string;
  summary: {
    totalIncome: number;
    totalExpense: number;
    netProfit: number;
  };
  transactions: ReportTransactionRow[];
}

export function ExportCSVButton({
  currency = "IDR",
  summary,
  transactions,
}: ExportCSVButtonProps) {
  const [exporting, setExporting] = useState(false);

  const handleExport = () => {
    setExporting(true);
    try {
      const csv = buildReportCsv({
        currency,
        totalIncome: summary.totalIncome,
        totalExpense: summary.totalExpense,
        netProfit: summary.netProfit,
        transactions,
      });
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Laporan_Keuangan_${currency}_${Date.now()}.csv`;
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
      {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
      <span>{exporting ? "Mengekspor..." : "Export CSV"}</span>
    </button>
  );
}
