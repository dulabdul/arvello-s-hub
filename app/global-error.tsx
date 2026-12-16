"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Critical global error:", error);
  }, [error]);

  return (
    <html lang="id">
      <body className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900 p-6 font-sans antialiased">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
          <h1 className="text-xl font-bold">Aplikasi Mengalami Gangguan</h1>
          <p className="text-sm text-slate-600">
            Terjadi kesalahan tak terduga pada sistem. Silakan muat ulang halaman.
          </p>
          {error?.digest && (
            <p className="text-xs font-mono text-slate-500">Kode: {error.digest}</p>
          )}
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 cursor-pointer"
            >
              Muat Ulang
            </button>
            <a
              href="/"
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
            >
              Ke Dashboard
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
