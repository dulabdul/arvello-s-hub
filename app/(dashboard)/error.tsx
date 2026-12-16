"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Dashboard caught an error:", error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] px-4 text-center">
      <div className="w-16 h-16 bg-rose-100 dark:bg-rose-900/30 text-brand-danger rounded-full flex items-center justify-center mb-5">
        <AlertCircle className="w-8 h-8" />
      </div>
      <h2 className="text-2xl font-bold font-serif text-brand-text mb-2">
        Gagal Memuat Halaman
      </h2>
      <p className="text-sm text-brand-muted mb-6 max-w-md mx-auto leading-relaxed">
        Terjadi kendala saat mengambil atau menampilkan data dashboard. Coba muat ulang halaman atau kembali ke ringkasan utama.
      </p>

      {error?.digest && (
        <div className="bg-brand-surface px-3.5 py-2 rounded-lg mb-6 border border-brand-border">
          <p className="text-xs font-mono text-brand-muted">
            Kode Referensi: {error.digest}
          </p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <Button onClick={() => reset()} variant="primary" icon={<RefreshCw className="w-4 h-4" />}>
          Coba Lagi
        </Button>
        <Link href="/">
          <Button variant="outline" icon={<LayoutDashboard className="w-4 h-4" />}>
            Kembali ke Dashboard
          </Button>
        </Link>
      </div>
    </div>
  );
}
