"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/Button";
import { Loader2, Trash2, Globe, Server, Info } from "lucide-react";
import { toast } from "sonner";

interface DnsRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied: boolean;
  ttl: number;
}

interface DnsManagerModalProps {
  domainId: string;
  domainName: string;
  isOpen: boolean;
  onClose: () => void;
}

export function DnsManagerModal({ domainId, domainName, isOpen, onClose }: DnsManagerModalProps) {
  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<DnsRecord | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchRecords = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/domains/${domainId}/dns`, { signal: controller.signal });
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(data.error || "Gagal memuat DNS");
      setRecords(Array.isArray(data) ? data : []);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setError(err.message);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [domainId]);

  useEffect(() => {
    if (isOpen && domainId) {
      setRecords([]);
      setError("");
      void fetchRecords();
    } else {
      abortRef.current?.abort();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen, domainId, fetchRecords]);

  const confirmDeleteRecord = async () => {
    if (!recordToDelete) return;
    setDeletingId(recordToDelete.id);
    try {
      const res = await fetch(`/api/domains/${domainId}/dns?recordId=${recordToDelete.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Gagal menghapus");
      }
      toast.success(`DNS Record ${recordToDelete.type} (${recordToDelete.name}) berhasil dihapus`);
      setRecords(records.filter(r => r.id !== recordToDelete.id));
      setRecordToDelete(null);
    } catch (err: any) {
      toast.error(err.message || "Gagal menghapus DNS Record");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`DNS Manager - ${domainName}`}
      description="Kelola DNS record langsung dari Cloudflare"
      maxWidth="lg"
    >
      <div className="space-y-4">
        {error && (
          <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm border border-rose-200">
            {error}
          </div>
        )}

        {/* Desktop Table View */}
        <div className="hidden sm:block border border-brand-border rounded-xl overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-brand-surface border-b border-brand-border text-brand-muted">
              <tr>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Name</th>
                <th className="px-4 py-2 font-medium">Content</th>
                <th className="px-4 py-2 font-medium">Proxy</th>
                <th className="px-4 py-2 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border bg-brand-bg">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-brand-muted">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-brand-primary" />
                    Mengambil data dari Cloudflare...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-brand-muted">
                    <Server className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    Belum ada DNS Record.
                  </td>
                </tr>
              ) : (
                records.map(record => (
                  <tr key={record.id} className="hover:bg-brand-surface">
                    <td className="px-4 py-3 font-semibold text-brand-primary">{record.type}</td>
                    <td className="px-4 py-3 font-medium text-brand-text truncate max-w-[150px]" title={record.name}>{record.name}</td>
                    <td className="px-4 py-3 text-brand-muted truncate max-w-[200px]" title={record.content}>{record.content}</td>
                    <td className="px-4 py-3">
                      {record.proxied ? (
                        <span className="text-amber-500 flex items-center gap-1 text-xs font-medium bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800"><Globe className="w-3 h-3"/> Proxied</span>
                      ) : (
                        <span className="text-slate-400 flex items-center gap-1 text-xs font-medium bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">DNS Only</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setRecordToDelete(record)}
                        disabled={deletingId === record.id}
                        className="p-1.5 rounded text-slate-400 hover:text-brand-danger hover:bg-brand-danger/10 disabled:opacity-50 transition-colors"
                        title="Hapus Record"
                      >
                        {deletingId === record.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card List View */}
        <div className="sm:hidden flex flex-col gap-2.5">
          {loading ? (
            <div className="py-8 text-center text-brand-muted bg-brand-surface rounded-xl border border-brand-border">
              <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-brand-primary" />
              Mengambil data dari Cloudflare...
            </div>
          ) : records.length === 0 ? (
            <div className="py-8 text-center text-brand-muted bg-brand-surface rounded-xl border border-brand-border">
              <Server className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              Belum ada DNS Record.
            </div>
          ) : (
            records.map((record) => (
              <div 
                key={record.id} 
                className="p-3 bg-brand-surface rounded-xl border border-brand-border flex flex-col gap-2 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-brand-primary/10 text-brand-primary border border-brand-primary/20">
                      {record.type}
                    </span>
                    {record.proxied ? (
                      <span className="text-amber-600 dark:text-amber-400 flex items-center gap-1 text-[11px] font-medium bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                        <Globe className="w-3 h-3" /> Proxied
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400 text-[11px] font-medium bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                        DNS Only
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => setRecordToDelete(record)}
                    disabled={deletingId === record.id}
                    className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-brand-danger hover:bg-brand-danger/10 active:scale-95 transition-all disabled:opacity-50"
                    title="Hapus Record"
                    aria-label={`Hapus ${record.name}`}
                  >
                    {deletingId === record.id ? <Loader2 className="w-4 h-4 animate-spin text-brand-danger" /> : <Trash2 className="w-4 h-4" />}
                  </button>
                </div>
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-brand-text break-all">{record.name}</div>
                  <div className="text-brand-muted font-mono text-[11px] break-all bg-brand-bg px-2 py-1 rounded border border-brand-border/60">
                    {record.content}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-brand-muted bg-brand-surface p-2.5 rounded-xl border border-brand-border">
          <Info className="w-4 h-4 shrink-0 text-brand-primary" />
          <span>Penambahan DNS Record untuk sementara diarahkan langsung via dashboard Cloudflare.</span>
        </div>

        <div className="pt-2 flex justify-end">
          <Button onClick={onClose} variant="primary" className="w-full sm:w-auto h-11 sm:h-9 text-sm font-semibold">Tutup</Button>
        </div>
      </div>

      {/* Confirmation Modal Hapus DNS */}
      <ConfirmModal
        isOpen={!!recordToDelete}
        onClose={() => setRecordToDelete(null)}
        onConfirm={confirmDeleteRecord}
        title="Hapus DNS Record"
        description={`Apakah Anda yakin ingin menghapus record ${recordToDelete?.type} (${recordToDelete?.name})? Aksi ini akan langsung terhubung ke Cloudflare.`}
        confirmText="Hapus Record"
        variant="danger"
        loading={!!deletingId}
      />
    </Modal>
  );
}
