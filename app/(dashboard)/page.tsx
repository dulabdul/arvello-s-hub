"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Topbar } from "@/components/modules/Topbar";
import { InvoicePaymentModal } from "@/components/modules/InvoicePaymentModal";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PROJECT_STATUS_MAP, INVOICE_STATUS_MAP } from "@/types/status";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { generateInvoicePDF } from "@/lib/services/invoice/pdf";
import { ProjectData, InvoiceData } from "@/lib/db/store";
import { getCached, setCached } from "@/lib/client/queryCache";
import {
  Briefcase,
  Receipt,
  Users,
  TrendingUp,
  ArrowRight,
  Plus,
  FileDown,
  CheckCircle2,
  Clock,
} from "lucide-react";

interface DashboardData {
  totalClients: number;
  activeProjectsCount: number;
  unpaidInvoicesCount: number;
  unpaidInvoicesAmount: number;
  netProfitAmount: number;
  totalPipelineValue: number;
  recentProjects: ProjectData[];
  recentInvoices: InvoiceData[];
}

export default function DashboardPage() {
  const initialDashboard = getCached<DashboardData>("/api/dashboard") ?? null;
  const [data, setData] = useState<DashboardData | null>(initialDashboard);
  const [loading, setLoading] = useState(!initialDashboard);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settleInvoice, setSettleInvoice] = useState<InvoiceData | null>(null);

  const fetchDashboard = async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/dashboard");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(json.error || "Gagal memuat data dashboard.");
        return;
      }
      setCached("/api/dashboard", json);
      setData(json);
    } catch (err) {
      console.error("Gagal memuat data dashboard:", err);
      setLoadError("Tidak dapat terhubung ke server dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const handleDownloadPDF = (inv: InvoiceData) => {
    const doc = generateInvoicePDF({
      number: inv.number,
      clientName: inv.clientName,
      clientCompany: inv.clientCompany,
      clientEmail: inv.clientEmail,
      projectName: inv.projectName,
      date: inv.createdAt.split("T")[0],
      dueDate: inv.dueDate,
      items: inv.items,
      subtotal: inv.subtotal,
      tax: inv.tax,
      discount: inv.discount,
      total: inv.total,
      currency: inv.currency,
      status: INVOICE_STATUS_MAP[inv.status as keyof typeof INVOICE_STATUS_MAP]?.label || inv.status,
    });
    doc.save(`${inv.number}.pdf`);
  };

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar
        title="Dashboard Utama"
        subtitle="Ringkasan performa dan pekerjaan aktif Anda"
        actions={
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Link href="/projects" className="hidden sm:inline-flex">
              <Button size="sm" variant="outline" icon={<Plus className="w-3.5 h-3.5" />}>
                Proyek
              </Button>
            </Link>
            <Link href="/invoices">
              <Button size="sm" variant="primary" icon={<Plus className="w-3.5 h-3.5" />} className="whitespace-nowrap">
                Invoice
              </Button>
            </Link>
          </div>
        }
      />

      <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-4 sm:space-y-6">
        {loadError && (
          <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 flex items-center justify-between gap-3 text-sm text-rose-700 dark:text-rose-300">
            <span>{loadError}</span>
            <Button size="sm" variant="outline" onClick={fetchDashboard}>
              Coba Lagi
            </Button>
          </div>
        )}
        {/* KPI Metrics Cards (Horizontal Snap-Scroll on Mobile, 4-Col Grid on Desktop) */}
        <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-4 sm:overflow-visible sm:pb-0 scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0">
          {/* Card 1: Proyek Aktif */}
          <div className="min-w-[78vw] sm:min-w-0 snap-center">
            <Card className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-brand-muted mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">Proyek Aktif</span>
                <div className="w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary flex items-center justify-center">
                  <Briefcase className="w-4 h-4" />
                </div>
              </div>
              <div>
                <div className="text-2xl font-bold text-brand-text">
                  {loading && !data ? (
                    <div className="h-8 w-14 rounded-md bg-slate-200 dark:bg-slate-700/60 animate-pulse" />
                  ) : (
                    data?.activeProjectsCount ?? 0
                  )}
                </div>
                <p className="text-xs text-brand-muted mt-1 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-brand-primary" />
                  Dalam pengerjaan &amp; negosiasi
                </p>
              </div>
            </Card>
          </div>

          {/* Card 2: Invoice Tertunda */}
          <div className="min-w-[78vw] sm:min-w-0 snap-center">
            <Card className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-brand-muted mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">Invoice Tertunda</span>
                <div className="w-8 h-8 rounded-lg bg-brand-warning/10 text-brand-warning flex items-center justify-center">
                  <Receipt className="w-4 h-4" />
                </div>
              </div>
              <div>
                <div className="text-2xl font-bold text-brand-text">
                  {loading && !data ? (
                    <div className="h-8 w-32 rounded-md bg-slate-200 dark:bg-slate-700/60 animate-pulse" />
                  ) : (
                    formatCurrency(data?.unpaidInvoicesAmount || 0)
                  )}
                </div>
                <p className="text-xs text-brand-warning mt-1 font-medium">
                  {loading && !data
                    ? "Memuat status tagihan..."
                    : `${data?.unpaidInvoicesCount ?? 0} invoice menunggu pembayaran`}
                </p>
              </div>
            </Card>
          </div>

          {/* Card 3: Profit Bersih */}
          <div className="min-w-[78vw] sm:min-w-0 snap-center">
            <Card className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-brand-muted mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">Profit Bersih</span>
                <div className="w-8 h-8 rounded-lg bg-brand-success/10 text-brand-success flex items-center justify-center">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div>
                <div className="text-2xl font-bold text-brand-success">
                  {loading && !data ? (
                    <div className="h-8 w-32 rounded-md bg-slate-200 dark:bg-slate-700/60 animate-pulse" />
                  ) : (
                    formatCurrency(data?.netProfitAmount || 0)
                  )}
                </div>
                <p className="text-xs text-brand-muted mt-1">Pemasukan dikurangi pengeluaran</p>
              </div>
            </Card>
          </div>

          {/* Card 4: Klien Aktif */}
          <div className="min-w-[78vw] sm:min-w-0 snap-center">
            <Card className="flex flex-col justify-between h-full">
              <div className="flex items-center justify-between text-brand-muted mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">Total Klien</span>
                <div className="w-8 h-8 rounded-lg bg-brand-info/10 text-brand-info flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div>
                <div className="text-2xl font-bold text-brand-text">
                  {loading && !data ? (
                    <div className="h-8 w-14 rounded-md bg-slate-200 dark:bg-slate-700/60 animate-pulse" />
                  ) : (
                    data?.totalClients ?? 0
                  )}
                </div>
                <p className="text-xs text-brand-muted mt-1">Klien dengan proyek atau tagihan aktif</p>
              </div>
            </Card>
          </div>
        </div>

        {/* 2-Column Section: Proyek Berjalan vs Invoice Terbaru */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Recent Projects (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-brand-text font-serif">
                  Proyek Terbaru
                </h3>
                <p className="text-xs text-brand-muted">Daftar proyek aktif dan perkembangannya</p>
              </div>
              <Link
                href="/projects"
                className="text-xs font-semibold text-brand-primary hover:text-brand-primary-dark flex items-center gap-1 group"
              >
                Lihat Kanban
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            <Card className="p-0 overflow-hidden">
              <div className="divide-y divide-brand-border">
                {loading && !data ? (
                  [...Array(3)].map((_, idx) => (
                    <div key={idx} className="p-4 flex items-center justify-between gap-4 animate-pulse">
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-44 rounded bg-slate-200 dark:bg-slate-700/60" />
                        <div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800" />
                      </div>
                      <div className="h-4 w-24 rounded bg-slate-200 dark:bg-slate-700/60 shrink-0" />
                    </div>
                  ))
                ) : data?.recentProjects && data.recentProjects.length > 0 ? (
                  data.recentProjects.map((p) => {
                    const statusMeta = PROJECT_STATUS_MAP[p.status as keyof typeof PROJECT_STATUS_MAP];
                    return (
                      <div
                        key={p.id}
                        className="p-4 flex items-center justify-between gap-4 hover:bg-brand-bg/50 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-semibold text-sm text-brand-text truncate">
                              {p.name}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta?.badgeClass}`}>
                              {statusMeta?.label || p.status}
                            </span>
                          </div>
                          <p className="text-xs text-brand-muted truncate">
                            {p.clientCompany || p.clientName} • Deadline: {p.deadline || "Belum ditentukan"}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-bold text-brand-text">
                            {formatCurrency(p.value)}
                          </p>
                          <span className="text-[10px] text-brand-muted uppercase tracking-wider">
                            {p.contractType}
                          </span>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-10 flex flex-col items-center justify-center text-center">
                    <div className="w-12 h-12 rounded-full bg-brand-bg flex items-center justify-center mb-3">
                      <Briefcase className="w-6 h-6 text-brand-muted" />
                    </div>
                    <p className="text-sm font-medium text-brand-text mb-1">Belum ada proyek</p>
                    <p className="text-xs text-brand-muted mb-4 max-w-xs">
                      Buat proyek pertama Anda untuk mulai melacak pekerjaan.
                    </p>
                    <Link href="/projects?action=new">
                      <Button size="sm" variant="primary">
                        + Proyek Baru
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Pending Invoices (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-brand-text font-serif">
                  Tagihan
                </h3>
                <p className="text-xs text-brand-muted">Invoice tertunda dan riwayat terbaru</p>
              </div>
              <Link
                href="/invoices"
                className="text-xs font-semibold text-brand-primary hover:text-brand-primary-dark flex items-center gap-1 group"
              >
                Semua Invoice
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>

            <Card className="p-0 overflow-hidden">
              <div className="divide-y divide-brand-border">
                {loading && !data ? (
                  [...Array(3)].map((_, idx) => (
                    <div key={idx} className="p-4 flex items-center justify-between gap-3 animate-pulse">
                      <div className="space-y-2 flex-1">
                        <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-700/60" />
                        <div className="h-3 w-40 rounded bg-slate-100 dark:bg-slate-800" />
                      </div>
                      <div className="h-8 w-16 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0" />
                    </div>
                  ))
                ) : data?.recentInvoices && data.recentInvoices.length > 0 ? (
                  data.recentInvoices.map((inv) => {
                    const statusMeta = INVOICE_STATUS_MAP[inv.status as keyof typeof INVOICE_STATUS_MAP];
                    const isPaid = inv.status === "PAID";
                    return (
                      <div
                        key={inv.id}
                        className="p-4 flex items-center justify-between gap-3 hover:bg-brand-bg/50 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-mono text-xs font-bold text-brand-text">
                              {inv.number}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusMeta?.badgeClass}`}>
                              {statusMeta?.label}
                            </span>
                          </div>
                          <p className="text-xs text-brand-muted truncate">{inv.clientName}</p>
                          <p className="text-xs font-semibold text-brand-text mt-0.5">
                            {formatCurrency(inv.total, inv.currency)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleDownloadPDF(inv)}
                            className="w-9 h-9 flex items-center justify-center text-brand-muted hover:text-brand-primary active:scale-95 hover:bg-brand-primary/10 rounded-lg transition-all"
                            title="Unduh PDF"
                            aria-label="Unduh PDF"
                          >
                            <FileDown className="w-4 h-4" />
                          </button>

                          {!isPaid && (
                            <button
                              onClick={() => setSettleInvoice(inv)}
                              className="w-9 h-9 flex items-center justify-center text-emerald-600 active:scale-95 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-all"
                              title="Lunasi sisa"
                              aria-label="Lunasi sisa"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="p-10 flex flex-col items-center justify-center text-center">
                    <div className="w-12 h-12 rounded-full bg-brand-bg flex items-center justify-center mb-3">
                      <Receipt className="w-6 h-6 text-brand-muted" />
                    </div>
                    <p className="text-sm font-medium text-brand-text mb-1">Tidak ada tagihan</p>
                    <p className="text-xs text-brand-muted mb-4 max-w-xs">
                      Saat ini tidak ada invoice yang harus dibayar oleh klien.
                    </p>
                    <Link href="/invoices?action=new">
                      <Button size="sm" variant="outline">
                        Buat Invoice
                      </Button>
                    </Link>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
      <InvoicePaymentModal
        key={settleInvoice?.id ?? "closed"}
        invoice={settleInvoice}
        initialMode="settle"
        onClose={() => setSettleInvoice(null)}
        onSaved={fetchDashboard}
      />
    </div>
  );
}
