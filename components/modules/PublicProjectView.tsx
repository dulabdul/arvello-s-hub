import { isPublicUrl, type PublicProject } from "@/lib/portfolio";

export function PublicProjectView({ project }: { project: PublicProject }) {
  const { name, publicSummary, stack, caseStudy, demoUrl, repoUrl } = project;
  return (
    <article className="space-y-3 py-5 wrap-anywhere">
      <h3 className="text-xl font-semibold">{name}</h3>
      {publicSummary && <p className="whitespace-pre-line">{publicSummary}</p>}
      {stack.length > 0 && <p className="text-sm">Teknologi · {stack.join(", ")}</p>}
      {caseStudy && <details>
        <summary className="cursor-pointer py-3 font-medium">Studi kasus</summary>
        <p className="whitespace-pre-line">{caseStudy}</p>
      </details>}
      <div className="flex flex-wrap gap-x-6 underline">
        {demoUrl && isPublicUrl(demoUrl) && <a className="py-3 underline" href={demoUrl} target="_blank" rel="noreferrer">Lihat demo</a>}
        {repoUrl && isPublicUrl(repoUrl) && <a className="py-3 underline" href={repoUrl} target="_blank" rel="noreferrer">Buka repositori</a>}
      </div>
    </article>
  );
}
