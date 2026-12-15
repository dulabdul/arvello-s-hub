import { getPortfolio } from "@/lib/db/portfolio";
import { PublicProjectView } from "@/components/modules/PublicProjectView";

export const dynamic = "force-dynamic";

export default async function PortfolioPage() {
  const { profile, projects } = await getPortfolio();
  return (
    <main className="mx-auto max-w-3xl px-5 py-12 sm:py-20 text-brand-text wrap-anywhere">
      <header className="space-y-4">
        <h1 className="text-3xl sm:text-4xl font-bold">{profile?.displayName ?? "Portofolio"}</h1>
        {profile ? <>
          {profile.bio && <p className="whitespace-pre-line leading-relaxed">{profile.bio}</p>}
          <div className="flex flex-wrap gap-x-6">
            {profile.email && <a className="py-3 underline" href={`mailto:${profile.email}`}>{profile.email}</a>}
            {profile.website && <a className="py-3 underline" href={profile.website} rel="noreferrer">Situs pribadi</a>}
          </div>
        </> : <p>Pemilik portofolio belum menambahkan profil.</p>}
      </header>
      <section className="mt-10">
        <h2 className="text-2xl font-bold mb-4">Proyek pilihan</h2>
        {!projects.length && <p>Pemilik portofolio belum menerbitkan proyek.</p>}
        <div className="divide-y divide-brand-border">
          {projects.map((project, index) => <PublicProjectView key={index} project={project} />)}
        </div>
      </section>
    </main>
  );
}
