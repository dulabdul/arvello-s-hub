import type { Metadata } from "next";
import Link from "next/link";
import { Topbar } from "@/components/modules/Topbar";
import { LinkButton, buttonClass } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Progress } from "@/components/ui/Progress";
import { EmptyState } from "@/components/ui/States";
import { getToday } from "@/lib/services/dashboard/today";
import { formatCurrency } from "@/lib/services/invoice/calculator";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Hari ini" };

export default async function TodayPage() {
  const { todayLabel, agenda, money, projects } = await getToday();
  const late = agenda.filter((item) => item.late).length;

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title="Hari ini"
        subtitle={todayLabel}
        actions={
          <>
            <LinkButton href="/invoices?action=new" size="sm">
              Buat invoice
            </LinkButton>
          </>
        }
      />
      <div className="mx-auto grid w-full max-w-7xl gap-x-10 gap-y-8 px-4 py-6 @lg:px-6 @5xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section aria-labelledby="agenda" className="min-w-0">
          <h2 id="agenda" className="font-serif text-xl font-bold text-brand-text">
            {agenda.length ? `${agenda.length} hal perlu ditangani` : "Perlu ditangani"}
          </h2>
          {late > 0 && <p className="mt-0.5 text-sm text-brand-danger">{late} di antaranya sudah lewat tanggal.</p>}
          {agenda.length === 0 ? (
            <EmptyState
              title="Tidak ada yang mendesak"
              description="Invoice lewat tempo, tenggat tugas, domain yang hampir habis, dan draf tagihan akan muncul di sini."
              action={
                <LinkButton href="/projects" variant="outline">
                  Buka proyek
                </LinkButton>
              }
            />
          ) : (
            <ul className="mt-4 divide-y divide-brand-border border-y border-brand-border">
              {agenda.map((item) => (
                <li key={item.id} className="flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium text-brand-text">{item.title}</p>
                    <p className="break-words text-sm text-brand-muted">{item.detail}</p>
                    <p className={`text-sm @xl:hidden ${item.late ? "text-brand-danger" : "text-brand-muted"}`}>{item.when}</p>
                  </div>
                  <p
                    className={`hidden shrink-0 text-sm tabular-nums @xl:block ${item.late ? "font-medium text-brand-danger" : "text-brand-muted"}`}
                  >
                    {item.when}
                  </p>
                  {item.action.external ? (
                    <a
                      href={item.action.href}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${item.action.label}: ${item.title}`}
                      className={buttonClass({ variant: "outline", size: "sm", className: "w-24 shrink-0" })}
                    >
                      {item.action.label}
                    </a>
                  ) : (
                    <Link
                      href={item.action.href}
                      aria-label={`${item.action.label}: ${item.title}`}
                      className={buttonClass({ variant: "outline", size: "sm", className: "w-24 shrink-0" })}
                    >
                      {item.action.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="min-w-0 space-y-8">
          <section aria-labelledby="uang" className="space-y-3">
            <h2 id="uang" className="font-serif text-xl font-bold text-brand-text">Uang bulan ini</h2>
            {money.map((row) => (
              <Card key={row.currency}>
                <p className="text-sm text-brand-muted">Bersih{money.length > 1 ? ` (${row.currency})` : ""}</p>
                <p className={`text-3xl font-bold tabular-nums ${row.net < 0 ? "text-brand-danger" : "text-brand-text"}`}>
                  {formatCurrency(row.net, row.currency)}
                </p>
                <dl className="mt-4 space-y-1.5 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-brand-muted">Masuk</dt>
                    <dd className="tabular-nums text-brand-text">{formatCurrency(row.incoming, row.currency)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-brand-muted">Keluar</dt>
                    <dd className="tabular-nums text-brand-text">{formatCurrency(row.outgoing, row.currency)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 border-t border-brand-border pt-2">
                    <dt className="text-brand-muted">
                      Belum dibayar klien
                      {row.receivableCount > 0 && ` (${row.receivableCount} invoice)`}
                    </dt>
                    <dd className="font-semibold tabular-nums text-brand-text">{formatCurrency(row.receivable, row.currency)}</dd>
                  </div>
                </dl>
              </Card>
            ))}
            <Link href="/finance" className="inline-flex min-h-11 items-center text-sm text-brand-primary underline underline-offset-4 md:min-h-0">
              Lihat laporan dan perkiraan
            </Link>
          </section>

          <section aria-labelledby="berjalan">
            <h2 id="berjalan" className="font-serif text-xl font-bold text-brand-text">Proyek berjalan</h2>
            {projects.length === 0 ? (
              <EmptyState
                title="Belum ada proyek berjalan"
                description="Proyek muncul di sini saat statusnya Berjalan atau Ditinjau."
                action={
                  <LinkButton href="/projects?action=new" variant="outline">
                    Buat proyek
                  </LinkButton>
                }
              />
            ) : (
              <ul className="mt-2 divide-y divide-brand-border">
                {projects.map((project) => (
                  <li key={project.id} className="py-3">
                    <Link
                      href={`/projects/${project.id}`}
                      className="break-words font-medium text-brand-text underline-offset-4 hover:text-brand-primary hover:underline"
                    >
                      {project.name}
                    </Link>
                    <p className="mb-2 text-sm text-brand-muted">
                      {project.clientName}
                      {project.deadline && (
                        <span className={project.deadline.late ? "text-brand-danger" : ""}>
                          , tenggat {project.deadline.label} ({project.deadline.when})
                        </span>
                      )}
                    </p>
                    <Progress done={project.done} total={project.total} label={`Kemajuan ${project.name}`} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
