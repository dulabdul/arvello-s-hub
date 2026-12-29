"use client";

import { useEffect } from "react";
import { Button, LinkButton } from "@/components/ui/Button";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Dashboard error:", error);
  }, [error]);

  return (
    <div role="alert" className="flex min-h-[70dvh] flex-col items-center justify-center px-4 text-center">
      <h1 className="font-serif text-2xl font-bold text-brand-text">Halaman ini gagal dimuat</h1>
      <p className="mt-2 max-w-md text-brand-muted">Data Anda tidak berubah. Muat ulang halaman ini, atau kembali ke halaman utama.</p>
      {error.digest && <p className="mt-2 text-sm text-brand-muted">Kode kesalahan: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Muat ulang</Button>
        <LinkButton href="/" variant="outline">
          Ke halaman utama
        </LinkButton>
      </div>
    </div>
  );
}
