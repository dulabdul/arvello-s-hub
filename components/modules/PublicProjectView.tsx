import { isPublicUrl, type PublicProject } from "@/lib/portfolio";

const linkClass = "inline-flex min-h-11 items-center text-brand-primary underline underline-offset-4";

export function PublicProjectView({ project }: { project: PublicProject }) {
  const { name, publicSummary, stack, caseStudy, demoUrl, repoUrl } = project;
  return (
    <article className="grid gap-x-10 gap-y-2 py-6 wrap-anywhere @3xl:grid-cols-[15rem_minmax(0,1fr)]">
      <h3 className="font-serif text-xl font-bold">{name}</h3>
      <div className="max-w-prose">
        {publicSummary && <p className="whitespace-pre-line leading-relaxed">{publicSummary}</p>}
        {stack.length > 0 && <p className="mt-2 text-sm text-brand-muted">Dibuat dengan {stack.join(", ")}</p>}
        {caseStudy && (
          <details>
            <summary className="min-h-11 cursor-pointer py-3 font-medium">Studi kasus</summary>
            <p className="whitespace-pre-line pb-2 leading-relaxed">{caseStudy}</p>
          </details>
        )}
        <div className="flex flex-wrap gap-x-6">
          {demoUrl && isPublicUrl(demoUrl) && (
            <a className={linkClass} href={demoUrl} target="_blank" rel="noreferrer">
              Buka situsnya
            </a>
          )}
          {repoUrl && isPublicUrl(repoUrl) && (
            <a className={linkClass} href={repoUrl} target="_blank" rel="noreferrer">
              Lihat kodenya
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
