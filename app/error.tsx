"use client";

import { useEffect } from "react";
import { Button, LinkButton } from "@/components/ui/Button";

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("App error:", error);
  }, [error]);

  return (
    <main role="alert" className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <h1 className="font-serif text-2xl font-bold">Halaman ini gagal dimuat</h1>
      <p className="mt-2 max-w-md text-brand-muted">Muat ulang halaman ini. Kalau tetap gagal, coba beberapa menit lagi.</p>
      {error.digest && <p className="mt-2 text-sm text-brand-muted">Kode kesalahan: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Muat ulang</Button>
        <LinkButton href="/" variant="outline">
          Ke halaman utama
        </LinkButton>
      </div>
    </main>
  );
}
