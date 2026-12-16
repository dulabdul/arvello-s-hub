"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw, LayoutDashboard } from "lucide-react";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled app error:", error);
  }, [error]);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-brand-bg px-4 py-12 text-brand-text">
      <div className="max-w-md w-full rounded-2xl border border-brand-border bg-brand-surface p-8 text-center shadow-sm space-y-5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-100 dark:bg-rose-950/40 text-brand-danger flex items-center justify-center">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold font-serif text-brand-text">
            Terjadi Kesalahan Halaman
          </h1>
          <p className="text-sm text-brand-muted leading-relaxed">
            Halaman mengalami kendala saat memuat data atau merender tampilan. Anda dapat mencoba muat ulang atau kembali ke Dashboard.
          </p>
        </div>
        {error?.digest && (
          <p className="text-[11px] font-mono text-brand-muted bg-brand-bg border border-brand-border rounded-lg px-3 py-1.5">
            Kode Referensi: {error.digest}
          </p>
        )}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-brand-primary hover:bg-brand-primary-dark text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Coba Lagi
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl border border-brand-border bg-brand-surface hover:bg-brand-bg text-brand-text text-sm font-medium transition-colors"
          >
            <LayoutDashboard className="w-4 h-4" />
            Ke Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
