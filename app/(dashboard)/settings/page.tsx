import type { Metadata } from "next";
import Link from "next/link";
import { BusinessProfileForm } from "@/components/modules/BusinessProfileForm";
import { PublicProfileForm } from "@/components/modules/PublicProfileForm";
import { Topbar } from "@/components/modules/Topbar";

export const metadata: Metadata = { title: "Pengaturan" };

const SECTIONS = [
  {
    id: "usaha",
    title: "Identitas usaha",
    description: "Tampil di invoice, proposal, dan laporan PDF.",
    form: <BusinessProfileForm />,
  },
  {
    id: "portofolio",
    title: "Profil portofolio",
    description: "Tampil di halaman portofolio yang bisa dibuka siapa saja.",
    form: <PublicProfileForm />,
    link: { href: "/portfolio", label: "Buka halaman portofolio" },
  },
];

export default function SettingsPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar title="Pengaturan" />
      <div className="mx-auto w-full max-w-5xl divide-y divide-brand-border px-4 @lg:px-6">
        {SECTIONS.map((section) => (
          <section key={section.id} aria-labelledby={section.id} className="grid gap-6 py-8 @4xl:grid-cols-[15rem_minmax(0,1fr)] @4xl:gap-10">
            <div>
              <h2 id={section.id} className="font-serif text-xl font-bold text-brand-text">{section.title}</h2>
              <p className="mt-1 text-sm text-brand-muted">{section.description}</p>
              {section.link && (
                <Link
                  href={section.link.href}
                  target="_blank"
                  className="mt-2 inline-flex min-h-11 items-center text-sm text-brand-primary underline underline-offset-4 md:min-h-0"
                >
                  {section.link.label}
                </Link>
              )}
            </div>
            <div className="@container min-w-0">{section.form}</div>
          </section>
        ))}
      </div>
    </div>
  );
}
