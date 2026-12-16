import Link from "next/link";
import { FileQuestion, ArrowLeft, LayoutDashboard } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-brand-bg px-4 py-12 text-brand-text">
      <div className="max-w-md w-full rounded-2xl border border-brand-border bg-brand-surface p-8 text-center shadow-sm space-y-5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-brand-primary/10 text-brand-primary flex items-center justify-center">
          <FileQuestion className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-primary">404 — Halaman Tidak Ditemukan</p>
          <h1 className="text-2xl font-bold font-serif text-brand-text">
            Rute yang Anda cari tidak tersedia
          </h1>
          <p className="text-sm text-brand-muted leading-relaxed">
            Halaman mungkin sudah dipindahkan, dihapus, atau alamat URL tidak sesuai.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-brand-primary hover:bg-brand-primary-dark text-white text-sm font-semibold transition-colors"
          >
            <LayoutDashboard className="w-4 h-4" />
            Ke Dashboard
          </Link>
          <Link
            href="/projects"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl border border-brand-border bg-brand-surface hover:bg-brand-bg text-brand-text text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Daftar Proyek
          </Link>
        </div>
      </div>
    </div>
  );
}
