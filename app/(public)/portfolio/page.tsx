import type { Metadata } from "next";
import { PublicProjectView } from "@/components/modules/PublicProjectView";
import { BrandMark } from "@/components/ui/BrandMark";
import { BRAND } from "@/lib/brand";
import { getPortfolio } from "@/lib/db/portfolio";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Portofolio" };

const linkClass = "inline-flex min-h-11 items-center text-brand-primary underline underline-offset-4";

export default async function PortfolioPage() {
  const { profile, projects } = await getPortfolio();
  return (
    <main className="mx-auto max-w-5xl px-5 py-8 @2xl:px-8 @2xl:py-12">
      <p className="flex items-center gap-3 font-semibold">
        <BrandMark width={44} />
        {BRAND.name}
      </p>
      <header className="mt-14 max-w-2xl">
        <h1 className="break-words font-serif text-4xl font-bold leading-tight @2xl:text-5xl">{profile?.displayName || "Portofolio"}</h1>
        {profile?.bio && <p className="mt-4 whitespace-pre-line break-words text-lg leading-relaxed">{profile.bio}</p>}
        <div className="mt-2 flex flex-wrap gap-x-6">
          {profile?.email && <a className={linkClass} href={`mailto:${profile.email}`}>{profile.email}</a>}
          {profile?.website && <a className={linkClass} href={profile.website} rel="noreferrer">Situs web</a>}
        </div>
      </header>
      <section className="mt-14 border-t-2 border-brand-primary pt-6">
        <h2 className="font-serif text-2xl font-bold">Proyek</h2>
        {projects.length === 0 && <p className="py-6 text-brand-muted">Belum ada proyek yang ditampilkan.</p>}
        <div className="divide-y divide-brand-border">
          {projects.map((project, index) => (
            <PublicProjectView key={index} project={project} />
          ))}
        </div>
      </section>
    </main>
  );
}
