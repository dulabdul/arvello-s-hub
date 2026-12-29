import type { Metadata } from "next";
import { LinkButton } from "@/components/ui/Button";

export const metadata: Metadata = { title: "Halaman tidak ditemukan" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <h1 className="font-serif text-2xl font-bold">Halaman tidak ditemukan</h1>
      <p className="mt-2 max-w-md text-brand-muted">Alamatnya salah, atau datanya sudah dihapus.</p>
      <LinkButton href="/" className="mt-6">
        Ke halaman utama
      </LinkButton>
    </main>
  );
}
