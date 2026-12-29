"use client";

import { useEffect } from "react";
import "./globals.css";

/** Replaces the root layout, so it cannot rely on the theme provider or on client navigation. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error("Global error:", error);
  }, [error]);

  return (
    <html lang="id">
      <body className="flex min-h-dvh items-center justify-center bg-brand-bg px-4 text-center text-brand-text">
        <main role="alert">
          <title>Aplikasi gagal dimuat</title>
          <h1 className="text-2xl font-bold">Aplikasi gagal dimuat</h1>
          <p className="mt-2 text-brand-muted">Muat ulang halaman. Kalau tetap gagal, coba beberapa menit lagi.</p>
          {error.digest && <p className="mt-2 text-sm text-brand-muted">Kode kesalahan: {error.digest}</p>}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 h-11 cursor-pointer rounded-lg bg-brand-primary px-4 font-medium text-brand-on-primary hover:bg-brand-primary-dark"
          >
            Muat ulang
          </button>
        </main>
      </body>
    </html>
  );
}
