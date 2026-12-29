import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InvoiceRows } from "@/components/modules/InvoiceRows";
import { ProjectActions, ProjectStatusSelect } from "@/components/modules/ProjectActions";
import { ProjectHours } from "@/components/modules/ProjectHours";
import { ProjectNotes } from "@/components/modules/ProjectNotes";
import { ProjectTasks } from "@/components/modules/ProjectTasks";
import { Topbar } from "@/components/modules/Topbar";
import { formatDate, relativeDay } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";
import { computeEnrichedBalance } from "@/lib/services/invoice/balanceQuery";
import { formatCurrency } from "@/lib/services/invoice/calculator";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Detail proyek" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, name: true, company: true } },
      tasks: {
        include: { invoice: { select: { id: true, number: true } } },
        orderBy: [{ done: "asc" }, { dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      },
      timeEntries: { include: { invoice: { select: { number: true } } }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] },
      activities: { orderBy: { createdAt: "desc" }, take: 50 },
      domains: { select: { id: true, name: true, expiresAt: true } },
      invoices: {
        orderBy: { createdAt: "desc" },
        include: { transactions: { where: { voidedAt: null, type: "INCOME" }, select: { amount: true, currency: true } } },
      },
    },
  });
  if (!project) notFound();

  const { client, tasks, timeEntries, activities, domains, invoices: rawInvoices, ...fields } = project;
  const invoices = rawInvoices.map((invoice) => ({ ...invoice, balance: computeEnrichedBalance(invoice, invoice.transactions) }));
  const issued = invoices.filter((invoice) => invoice.status !== "DRAFT");
  const billed = issued.reduce((sum, invoice) => sum + invoice.total, 0);
  const paid = issued.reduce((sum, invoice) => sum + invoice.balance.paidAmount, 0);
  const money = (amount: number) => formatCurrency(amount, project.currency);

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title={project.name}
        subtitle={client.company || client.name}
        back={{ href: "/projects", label: "Kembali ke daftar proyek" }}
        actions={<ProjectActions project={fields} />}
      />
      <div className="mx-auto grid w-full max-w-7xl gap-x-12 gap-y-10 px-4 py-6 @lg:px-6 @5xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-12">
          {project.description && <p className="max-w-prose whitespace-pre-wrap break-words text-brand-text">{project.description}</p>}
          <ProjectTasks projectId={project.id} currency={project.currency} tasks={tasks} />
          {project.contractType === "HOURLY" && (
            <ProjectHours projectId={project.id} currency={project.currency} hourlyRate={project.hourlyRate} entries={timeEntries} />
          )}
          <ProjectNotes projectId={project.id} notes={activities} />
        </div>

        <aside aria-label="Ringkasan proyek" className="min-w-0 space-y-6">
          <div>
            <p className="text-sm text-brand-muted">{project.contractType === "HOURLY" ? "Perkiraan nilai" : "Nilai proyek"}</p>
            <p className="text-3xl font-bold tabular-nums text-brand-text">{money(project.value)}</p>
            <dl className="mt-3 space-y-1.5 text-sm">
              {[
                ["Ditagih", money(billed)],
                ["Dibayar", money(paid)],
                ...(project.value > billed ? [["Belum ditagih", money(project.value - billed)]] : []),
                ...(project.hourlyRate ? [["Tarif per jam", money(project.hourlyRate)]] : []),
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b border-brand-border pb-1.5">
                  <dt className="text-brand-muted">{label}</dt>
                  <dd className="tabular-nums text-brand-text">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <ProjectStatusSelect project={{ id: project.id, status: project.status }} />
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-brand-muted">Klien</dt>
              <dd>
                <Link href={`/clients/${client.id}`} className="text-brand-primary underline underline-offset-4">
                  {client.company ? `${client.name}, ${client.company}` : client.name}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-brand-muted">Waktu</dt>
              <dd className="text-brand-text">
                {project.startDate ? `Mulai ${formatDate(project.startDate)}` : "Tanggal mulai belum diatur"}
                <br />
                {project.deadline ? `Tenggat ${formatDate(project.deadline)} (${relativeDay(project.deadline)})` : "Tenggat belum diatur"}
              </dd>
            </div>
            {domains.length > 0 && (
              <div>
                <dt className="text-brand-muted">Domain</dt>
                {domains.map((domain) => (
                  <dd key={domain.id}>
                    <Link href={`/domains/${domain.id}`} className="break-all text-brand-primary underline underline-offset-4">
                      {domain.name}
                    </Link>
                    {domain.expiresAt && <span className="text-brand-muted"> berakhir {formatDate(domain.expiresAt)}</span>}
                  </dd>
                ))}
              </div>
            )}
          </dl>
          <section aria-labelledby="invoice-proyek">
            <h2 id="invoice-proyek" className="font-semibold text-brand-text">Invoice</h2>
            <InvoiceRows invoices={invoices} empty="Belum ada invoice untuk proyek ini." />
          </section>
        </aside>
      </div>
    </div>
  );
}
