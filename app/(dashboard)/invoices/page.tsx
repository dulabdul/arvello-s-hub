"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import DashboardLoading from "../loading";
import { Topbar } from "@/components/modules/Topbar";
import { DataExportMenu } from "@/components/modules/DataExportMenu";
import { SendInvoiceEmailModal } from "@/components/modules/SendInvoiceEmailModal";
import { InvoicePaymentModal } from "@/components/modules/InvoicePaymentModal";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Input, Select, CurrencyInput } from "@/components/ui/Input";
import { InvoiceData, ClientData, ProjectData } from "@/lib/db/store";
import { INVOICE_STATUS_MAP } from "@/types/status";
import { toast } from "sonner";
import {
  formatCurrency,
  InvoiceItem,
  calculateSubtotal,
  calculateTotal,
} from "@/lib/services/invoice/calculator";
import { generateInvoicePDF } from "@/lib/services/invoice/pdf";
import { getCached, setCached } from "@/lib/client/queryCache";
import {
  Receipt,
  Plus,
  FileDown,
  CheckCircle2,
  Trash2,
  Trash,
  Building,
  Calendar,
  Loader2,
  Mail,
} from "lucide-react";

function InvoicesContent() {
  const searchParams = useSearchParams();
  const preselectedProjectId = searchParams.get("projectId");
  const preselectedClientId = searchParams.get("clientId");
  const actionParam = searchParams.get("action");
  const handledActionRef = React.useRef(false);

  const cachedInvoices = getCached<InvoiceData[]>("/api/invoices");
  const cachedClients = getCached<ClientData[]>("/api/clients");
  const cachedProjects = getCached<ProjectData[]>("/api/projects?lite=1");
  const [invoices, setInvoices] = useState<InvoiceData[]>(cachedInvoices ?? []);
  const [clients, setClients] = useState<ClientData[]>(cachedClients ?? []);
  const [projects, setProjects] = useState<ProjectData[]>(cachedProjects ?? []);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(!cachedInvoices);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [currency, setCurrency] = useState("IDR");
  const [dueDate, setDueDate] = useState("");
  const [taxRate, setTaxRate] = useState<number | "">(0);
  const [discount, setDiscount] = useState<number | "">(0);
  const [items, setItems] = useState<InvoiceItem[]>([
    { id: "1", description: "Jasa Pembuatan Sistem & Integrasi", quantity: 1, rate: 0, amount: 0 },
  ]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [invoiceToDelete, setInvoiceToDelete] = useState<InvoiceData | null>(null);
  const [invoiceToEmail, setInvoiceToEmail] = useState<InvoiceData | null>(null);
  const [paymentModal, setPaymentModal] = useState<{ invoice: InvoiceData; mode: "partial" | "settle" } | null>(null);

  const openCreateModal = React.useCallback((
    projList: ProjectData[],
    defClientId?: string,
    defProjectId?: string
  ) => {
    const cId = defClientId || "";
    const pList = projList.filter((p) => !cId || p.clientId === cId);
    const pId = defProjectId || pList[0]?.id || "";

    const selectedProj = projList.find((p) => p.id === pId);
    const projValue = selectedProj?.value || 0;

    setSelectedClientId(cId);
    setSelectedProjectId(pId);
    setCurrency("IDR");

    // 14 days default due date
    const d = new Date();
    d.setDate(d.getDate() + 14);
    setDueDate(d.toISOString().split("T")[0]);

    setItems([
      {
        id: "item-1",
        description: selectedProj ? `Pengerjaan Proyek: ${selectedProj.name}` : "Jasa Pengembangan Web",
        quantity: 1,
        rate: projValue,
        amount: projValue,
      },
    ]);
    setTaxRate(0);
    setDiscount(0);
    setFormError("");
    setIsModalOpen(true);
  }, []);

  const fetchData = React.useCallback(async () => {
    try {
      const [invRes, clientRes, projRes] = await Promise.all([
        fetch("/api/invoices"),
        fetch("/api/clients"),
        fetch("/api/projects?lite=1"),
      ]);
      
      if (!invRes.ok || !clientRes.ok || !projRes.ok) {
        throw new Error(`API Error: ${invRes.status} ${clientRes.status} ${projRes.status}`);
      }

      const [invData, clientData, projData] = await Promise.all([
        invRes.json(),
        clientRes.json(),
        projRes.json(),
      ]);
      
      setCached("/api/invoices", invData);
      setCached("/api/clients", clientData);
      setCached("/api/projects?lite=1", projData);
      setLoadFailed(false);
      setInvoices(invData);
      setClients(clientData);
      setProjects(projData);

      // Auto-open modal if navigated with projectId or action=new query
      if (preselectedProjectId && preselectedClientId && !handledActionRef.current) {
        handledActionRef.current = true;
        openCreateModal(projData, preselectedClientId, preselectedProjectId);
      } else if (actionParam === "new" && !handledActionRef.current) {
        handledActionRef.current = true;
        openCreateModal(projData, clientData[0]?.id);
      }
      const targetInvoiceId = searchParams.get("invoiceId");
      if (targetInvoiceId) {
        const match = (invData as InvoiceData[]).find((i) => i.id === targetInvoiceId);
        if (match) setPaymentModal({ invoice: match, mode: "partial" });
      }
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [preselectedProjectId, preselectedClientId, actionParam, openCreateModal, searchParams]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleClientChange = (cId: string) => {
    setSelectedClientId(cId);
    const pList = projects.filter((p) => p.clientId === cId);
    if (pList.length > 0) {
      setSelectedProjectId(pList[0].id);
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === 0
            ? {
                ...item,
                description: `Pengerjaan Proyek: ${pList[0].name}`,
                rate: pList[0].value,
                amount: pList[0].value,
              }
            : item
        )
      );
    } else {
      setSelectedProjectId("");
    }
  };

  const handleProjectChange = (pId: string) => {
    setSelectedProjectId(pId);
    const selectedProj = projects.find((p) => p.id === pId);
    if (selectedProj) {
      setItems((prev) =>
        prev.map((item, idx) =>
          idx === 0
            ? {
                ...item,
                description: `Pengerjaan Proyek: ${selectedProj.name}`,
                rate: selectedProj.value,
                amount: selectedProj.value,
              }
            : item
        )
      );
    }
  };

  const handleItemChange = (index: number, field: keyof InvoiceItem, value: string | number) => {
    const updated = [...items];
    const current = { ...updated[index], [field]: value };
    if (field === "quantity" || field === "rate") {
      current.amount = (Number(current.quantity) || 0) * (Number(current.rate) || 0);
    }
    updated[index] = current;
    setItems(updated);
  };

  const addItemRow = () => {
    setItems([
      ...items,
      { id: `item-${Date.now()}`, description: "", quantity: 1, rate: 0, amount: 0 },
    ]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
  };

  const subtotal = calculateSubtotal(items);
  const taxAmount = (subtotal * (Number(taxRate) || 0)) / 100;
  const total = calculateTotal(subtotal, taxAmount, Number(discount) || 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    setSaving(true);

    try {
      if (!selectedClientId || !selectedProjectId) {
        throw new Error("Pilih klien dan proyek terlebih dahulu.");
      }

      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: selectedClientId,
          projectId: selectedProjectId,
          dueDate,
          currency,
          tax: taxAmount,
          discount: Number(discount) || 0,
          items: items.map(i => ({ ...i, quantity: Number(i.quantity) || 0, rate: Number(i.rate) || 0 })),
          status: "UNPAID",
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Gagal membuat invoice");
      }

      const created: InvoiceData = await res.json();
      setInvoices(previous => [created, ...previous]);
      toast.success("Invoice berhasil dibuat!");
      setIsModalOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error && !(err instanceof TypeError || err instanceof SyntaxError)
        ? err.message
        : "Periksa koneksi dan muat ulang daftar invoice sebelum membuat tagihan lagi.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteInvoice = async () => {
    if (!invoiceToDelete) return;
    setDeletingId(invoiceToDelete.id);
    try {
      const res = await fetch(`/api/invoices/${invoiceToDelete.id}`, { method: "DELETE" });
      if (res.ok) {
        toast.success(`Invoice "${invoiceToDelete.number}" berhasil dihapus`);
        setInvoiceToDelete(null);
        setInvoices(previous => previous.filter(item => item.id !== invoiceToDelete.id));
      } else {
        const errData = await res.json().catch(() => null);
        toast.error(errData?.error || "Gagal menghapus invoice");
      }
    } catch (err) {
      console.error(err);
      toast.error("Muat ulang halaman untuk memeriksa apakah invoice sudah dihapus.");
    } finally {
      setDeletingId(null);
    }
  };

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
      status: INVOICE_STATUS_MAP[inv.status]?.label || inv.status,
    });
    doc.save(`${inv.number}.pdf`);
  };

  // Filtered list
  const filtered = invoices.filter((inv) => {
    if (statusFilter === "ALL") return true;
    if (statusFilter === "UNPAID") return inv.status === "UNPAID" || inv.status === "SENT";
    return inv.status === statusFilter;
  });

  const clientProjects = projects.filter((p) => p.clientId === selectedClientId);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const overdueInvoices = invoices.filter(inv => inv.status === "OVERDUE" || (inv.status !== "PAID" && new Date(inv.dueDate) < today));
  
  const dueSoonInvoices = invoices.filter(inv => {
    if (inv.status === "PAID" || inv.status === "OVERDUE") return false;
    const due = new Date(inv.dueDate);
    if (due < today) return false;
    const diffTime = due.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays <= 3;
  });

  return (
    <div className="flex flex-col min-h-screen">
      <Topbar
        title="Invoice & Penagihan"
        subtitle="Buat tagihan, kelola status pelunasan, dan unduh PDF resmi"
        actions={
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <DataExportMenu entity="invoices" />
            </div>
            <Button
              onClick={() => openCreateModal(projects, clients[0]?.id)}
              size="sm"
              variant="primary"
              icon={<Plus className="w-4 h-4" />}
              className="whitespace-nowrap"
            >
              <span className="sm:hidden">Buat</span>
              <span className="hidden sm:inline">Buat Invoice</span>
            </Button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 max-w-7xl mx-auto w-full space-y-4 sm:space-y-6">
        {/* Reminder Banners */}
        {overdueInvoices.length > 0 && (
          <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-800 dark:text-rose-300 p-4 rounded-xl flex items-start gap-3 shadow-sm">
            <div className="bg-rose-100 dark:bg-rose-900/50 p-2 rounded-full shrink-0"><Calendar className="w-5 h-5 text-rose-600 dark:text-rose-400" /></div>
            <div>
              <h4 className="font-semibold text-sm">Invoice Overdue</h4>
              <p className="text-xs mt-1 leading-relaxed opacity-90">Terdapat {overdueInvoices.length} tagihan yang telah melewati batas waktu pembayaran. Disarankan untuk segera mengirimkan pengingat kepada klien.</p>
            </div>
          </div>
        )}
        
        {dueSoonInvoices.length > 0 && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 p-4 rounded-xl flex items-start gap-3 shadow-sm">
            <div className="bg-amber-100 dark:bg-amber-900/50 p-2 rounded-full shrink-0"><Calendar className="w-5 h-5 text-amber-600 dark:text-amber-400" /></div>
            <div>
              <h4 className="font-semibold text-sm">Mendekati Jatuh Tempo</h4>
              <p className="text-xs mt-1 leading-relaxed opacity-90">Terdapat {dueSoonInvoices.length} tagihan yang akan jatuh tempo dalam 3 hari ke depan.</p>
            </div>
          </div>
        )}

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 dark:border-slate-800 pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
          {[
            { id: "ALL", label: "Semua Tagihan" },
            { id: "UNPAID", label: "Menunggu Pembayaran" },
            { id: "PAID", label: "Lunas" },
            { id: "DRAFT", label: "Draft" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`shrink-0 whitespace-nowrap text-xs font-semibold px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? "bg-brand-primary text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loadFailed && (
          <div role="alert">
            Daftar invoice gagal dimuat.{" "}
            <button type="button" className="underline" onClick={() => void fetchData()}>
              Coba lagi
            </button>
          </div>
        )}
        {loading && !invoices.length ? (
          <div className="space-y-3 animate-pulse">
            {[...Array(4)].map((_, idx) => (
              <div key={idx} className="rounded-2xl border border-brand-border bg-brand-surface p-4 flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-36 rounded bg-slate-200 dark:bg-slate-700/60" />
                  <div className="h-3 w-48 rounded bg-slate-100 dark:bg-slate-800" />
                </div>
                <div className="h-6 w-24 rounded bg-slate-200 dark:bg-slate-700/60 shrink-0" />
              </div>
            ))}
          </div>
        ) : loadFailed && !invoices.length ? null : filtered.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 flex items-center justify-center mx-auto">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-bold text-slate-800 dark:text-slate-200">
                Belum Ada Invoice
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Buat invoice pertama Anda dari proyek yang sedang berjalan untuk dikirim ke klien.
              </p>
            </div>
            <Button
              onClick={() => openCreateModal(projects, clients[0]?.id)}
              variant="primary"
              size="sm"
              icon={<Plus className="w-4 h-4" />}
            >
              Buat Invoice Baru
            </Button>
          </div>
        ) : (
          <>
          <Card className="hidden sm:block !p-0 overflow-hidden">
            {/* Desktop Table View */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase font-semibold border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="p-3.5">Nomor Invoice</th>
                    <th className="p-3.5">Klien & Proyek</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Jatuh Tempo</th>
                    <th className="p-3.5">Total Tagihan</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((inv) => {
                    const statusMeta = INVOICE_STATUS_MAP[inv.status];
                    const isPaid = inv.status === "PAID";
                    return (
                      <tr
                        key={inv.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="p-3.5">
                          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                            {inv.number}
                          </span>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {inv.createdAt.split("T")[0]}
                          </p>
                        </td>

                        <td className="p-3.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {inv.clientName}
                          </p>
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <Building className="w-3 h-3 text-slate-400" />
                            {inv.projectName}
                          </p>
                        </td>

                        <td className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                inv.paymentState === "PARTIAL"
                                  ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900"
                                  : statusMeta?.badgeClass
                              }`}
                            >
                              {inv.paymentState === "PARTIAL" ? "Dibayar sebagian" : statusMeta?.label}
                            </span>
                            {inv.overdue && inv.status !== "OVERDUE" && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900">
                                Terlambat
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="p-3.5 text-slate-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-slate-400" />
                            {inv.dueDate}
                          </span>
                        </td>

                        <td className="p-3.5 font-bold text-slate-900 dark:text-slate-100">
                          <div>{formatCurrency(inv.total, inv.currency)}</div>
                          {inv.paymentState === "PARTIAL" && inv.remainingAmount !== undefined && (
                            <div className="text-[11px] font-normal text-brand-primary">
                              Sisa: {formatCurrency(inv.remainingAmount, inv.currency)}
                            </div>
                          )}
                        </td>

                        <td className="p-3.5 text-right space-x-2">
                          <Button
                            onClick={() => handleDownloadPDF(inv)}
                            size="sm"
                            variant="outline"
                            icon={<FileDown className="w-3.5 h-3.5" />}
                          >
                            PDF
                          </Button>
                          <Button
                            onClick={() => setInvoiceToEmail(inv)}
                            size="sm"
                            variant="outline"
                            icon={<Mail className="w-3.5 h-3.5" />}
                          >
                            Kirim
                          </Button>

                          {!isPaid ? (
                            <Button
                              onClick={() => setPaymentModal({ invoice: inv, mode: "partial" })}
                              size="sm"
                              variant="secondary"
                              disabled={!!deletingId}
                              className="text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300"
                              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            >
                              Catat pembayaran
                            </Button>
                          ) : (
                            <Button
                              onClick={() => setPaymentModal({ invoice: inv, mode: "partial" })}
                              size="sm"
                              variant="outline"
                              icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                            >
                              Riwayat
                            </Button>
                          )}

                          <button
                            onClick={() => setInvoiceToDelete(inv)}
                            disabled={!!deletingId}
                            className={`p-1.5 text-slate-400 hover:text-rose-600 rounded ${deletingId === inv.id ? 'opacity-50 cursor-wait text-rose-600' : ''}`}
                            title="Hapus Invoice"
                          >
                            {deletingId === inv.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile Native Card List View */}
          <div className="sm:hidden flex flex-col gap-3">
            {filtered.map((inv) => {
              const statusMeta = INVOICE_STATUS_MAP[inv.status];
              const isPaid = inv.status === "PAID";
              return (
                <div
                  key={inv.id}
                  className="rounded-2xl border border-brand-border bg-brand-surface p-4 flex flex-col gap-3 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-mono font-bold text-sm text-brand-primary">
                        {inv.number}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap ${
                          inv.paymentState === "PARTIAL"
                            ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900"
                            : statusMeta?.badgeClass
                        }`}
                      >
                        {inv.paymentState === "PARTIAL" ? "Dibayar sebagian" : statusMeta?.label}
                      </span>
                    </div>
                    <span className="text-[11px] text-brand-muted shrink-0">
                      {inv.createdAt.split("T")[0]}
                    </span>
                  </div>

                  <div className="flex justify-between items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-brand-text truncate">
                        {inv.clientName}
                      </p>
                      <p className="text-xs text-brand-muted flex items-center gap-1 mt-0.5 truncate">
                        <Building className="w-3.5 h-3.5 text-brand-muted shrink-0" />
                        <span className="truncate">{inv.projectName}</span>
                      </p>
                      <p className="text-[11px] text-brand-muted mt-1 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-brand-muted shrink-0" />
                        Jatuh Tempo: {inv.dueDate}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-[10px] text-brand-muted uppercase tracking-wider">Total Tagihan</p>
                      <p className="text-base font-bold text-brand-text mt-0.5 tabular-nums">
                        {formatCurrency(inv.total, inv.currency)}
                      </p>
                      {inv.paymentState === "PARTIAL" && inv.remainingAmount !== undefined && (
                        <p className="text-[11px] font-medium text-brand-primary mt-0.5 tabular-nums">
                          Sisa: {formatCurrency(inv.remainingAmount, inv.currency)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Mobile Action Buttons: non-wrapping, clean 2-row hierarchy */}
                  <div className="pt-2.5 border-t border-brand-border flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      {!isPaid ? (
                        <Button
                          onClick={() => setPaymentModal({ invoice: inv, mode: "partial" })}
                          size="sm"
                          variant="secondary"
                          disabled={!!deletingId}
                          className="flex-1 min-h-[42px] px-3 text-xs whitespace-nowrap text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300"
                          icon={<CheckCircle2 className="w-4 h-4 shrink-0" />}
                        >
                          Catat pembayaran
                        </Button>
                      ) : (
                        <Button
                          onClick={() => setPaymentModal({ invoice: inv, mode: "partial" })}
                          size="sm"
                          variant="outline"
                          className="flex-1 min-h-[42px] px-3 text-xs whitespace-nowrap"
                          icon={<CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />}
                        >
                          Riwayat Pembayaran
                        </Button>
                      )}
                      <button
                        onClick={() => setInvoiceToDelete(inv)}
                        disabled={!!deletingId}
                        className="w-11 h-11 shrink-0 flex items-center justify-center text-brand-muted hover:text-rose-600 active:scale-95 rounded-lg border border-brand-border hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        title="Hapus Invoice"
                        aria-label="Hapus Invoice"
                      >
                        {deletingId === inv.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        onClick={() => handleDownloadPDF(inv)}
                        size="sm"
                        variant="outline"
                        className="w-full min-h-[40px] px-3 text-xs whitespace-nowrap"
                        icon={<FileDown className="w-4 h-4 shrink-0" />}
                      >
                        Unduh PDF
                      </Button>
                      <Button
                        onClick={() => setInvoiceToEmail(inv)}
                        size="sm"
                        variant="outline"
                        className="w-full min-h-[40px] px-3 text-xs whitespace-nowrap"
                        icon={<Mail className="w-4 h-4 shrink-0" />}
                      >
                        Kirim Email
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          </>
        )}
      </div>

      {/* Modal Form Buat Invoice */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Buat Invoice Baru"
        description="Pilih klien dan proyek untuk meng-generate invoice resmi siap download."
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Pilih Klien"
              required
              value={selectedClientId}
              onChange={(e) => handleClientChange(e.target.value)}
              options={clients.map((c) => ({
                value: c.id,
                label: `${c.name} ${c.company ? `(${c.company})` : ""}`,
              }))}
            />

            <Select
              label="Pilih Proyek"
              required
              value={selectedProjectId}
              onChange={(e) => handleProjectChange(e.target.value)}
              options={
                clientProjects.length > 0
                  ? clientProjects.map((p) => ({ value: p.id, label: p.name }))
                  : [{ value: "", label: "Tidak ada proyek untuk klien ini" }]
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Batas Jatuh Tempo"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />

            <Select
              label="Mata Uang"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              options={[
                { value: "IDR", label: "IDR (Rupiah Indonesia)" },
                { value: "USD", label: "USD (US Dollar)" },
              ]}
            />
          </div>

          {/* Dynamic Item Rows */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                Rincian Item Tagihan
              </label>
              <Button
                type="button"
                onClick={addItemRow}
                size="sm"
                variant="ghost"
                icon={<Plus className="w-3 h-3" />}
              >
                Tambah Item
              </Button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div
                  key={item.id}
                  className="grid grid-cols-12 gap-2 items-center bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-lg border border-slate-200/60 dark:border-slate-700/60"
                >
                  <div className="col-span-12 sm:col-span-6">
                    <input
                      type="text"
                      placeholder="Deskripsi item / milestone..."
                      required
                      value={item.description}
                      onChange={(e) => handleItemChange(idx, "description", e.target.value)}
                      className="w-full text-xs h-9 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      placeholder="Qty"
                      required
                      value={item.quantity}
                      onChange={(e) => handleItemChange(idx, "quantity", e.target.value === "" ? "" : Number(e.target.value))}
                      className="w-full text-xs h-9 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div className="col-span-7 sm:col-span-3">
                    <CurrencyInput
                      prefix={currency === "IDR" ? "Rp" : "$"}
                      allowDecimal={currency !== "IDR"}
                      placeholder="Tarif"
                      required
                      value={Number(item.rate)}
                      onChange={(val) => handleItemChange(idx, "rate", val)}
                      className="!h-9 !text-xs !pl-9"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => removeItemRow(idx)}
                      disabled={items.length <= 1}
                      className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 active:scale-95 rounded-lg disabled:opacity-30 transition-colors"
                      title="Hapus baris item"
                      aria-label="Hapus baris item"
                    >
                      <Trash className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Subtotal & Calculations */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 bg-slate-50/50 dark:bg-slate-800/30 p-3 rounded-lg text-xs">
            <div className="flex justify-between text-slate-600 dark:text-slate-400">
              <span>Subtotal:</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {formatCurrency(subtotal, currency)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <label className="text-[11px] text-slate-500">Pajak PPN (%):</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value === "" ? "" : Number(e.target.value))}
                  className="w-full mt-1 text-xs h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Diskon Khusus:</label>
                <CurrencyInput
                  prefix={currency === "IDR" ? "Rp" : "$"}
                  allowDecimal={currency !== "IDR"}
                  value={Number(discount)}
                  onChange={(val) => setDiscount(val)}
                  className="!h-8 mt-1 !text-xs !pl-9"
                />
              </div>
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-bold text-indigo-600 dark:text-indigo-400">
              <span>Total Tagihan:</span>
              <span className="text-base">{formatCurrency(total, currency)}</span>
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 p-2.5 rounded-lg">
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsModalOpen(false)}
              disabled={saving}
              className="w-full sm:w-auto h-11 sm:h-9 text-sm font-medium"
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={saving}
              loadingText="Menyimpan..."
              className="w-full sm:w-auto h-11 sm:h-9 text-sm font-semibold"
            >
              Buat & Terbitkan Invoice
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Pembayaran DP & Pelunasan */}
      <InvoicePaymentModal
        key={paymentModal?.invoice.id ?? "closed"}
        invoice={paymentModal?.invoice ?? null}
        initialMode={paymentModal?.mode}
        onClose={() => setPaymentModal(null)}
        onSaved={fetchData}
      />

      {/* Modal Kirim Email Invoice */}
      <SendInvoiceEmailModal
        key={invoiceToEmail?.id ?? "closed"}
        invoice={invoiceToEmail}
        onClose={() => setInvoiceToEmail(null)}
        onQueued={fetchData}
      />

      {/* Confirmation Modal Hapus Invoice */}
      <ConfirmModal
        isOpen={!!invoiceToDelete}
        onClose={() => setInvoiceToDelete(null)}
        onConfirm={confirmDeleteInvoice}
        title="Hapus Invoice"
        description={`Apakah Anda yakin ingin menghapus invoice "${invoiceToDelete?.number}"? Data pembayaran dan arus kas yang terhubung dengan invoice ini akan diperbarui.`}
        confirmText="Hapus Invoice"
        variant="danger"
        loading={!!deletingId}
      />
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <InvoicesContent />
    </Suspense>
  );
}
