import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { ClientActions } from "@/components/modules/ClientActions";
import { InvoiceRows } from "@/components/modules/InvoiceRows";
import { Topbar } from "@/components/modules/Topbar";
import { Badge } from "@/components/ui/Badge";
import { LinkButton, buttonClass } from "@/components/ui/Button";
import { prisma } from "@/lib/db/prisma";
import { formatDate } from "@/lib/dates";
import { computeEnrichedBalance } from "@/lib/services/invoice/balanceQuery";
import { formatCurrency } from "@/lib/services/invoice/calculator";
import { whatsappNumber, whatsappUrl } from "@/lib/whatsapp";
import { PROJECT_STATUS_MAP, PROPOSAL_STATUS_MAP } from "@/types/status";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Detail klien" };

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      projects: { orderBy: { createdAt: "desc" } },
      proposals: { orderBy: { createdAt: "desc" } },
      invoices: {
        orderBy: { createdAt: "desc" },
        include: { transactions: { where: { voidedAt: null, type: "INCOME" }, select: { amount: true, currency: true } } },
      },
    },
  });
  if (!client) notFound();

  const invoices = client.invoices.map((invoice) => ({ ...invoice, balance: computeEnrichedBalance(invoice, invoice.transactions) }));
  const issued = invoices.filter((invoice) => invoice.status !== "DRAFT");
  const totals = [...new Set(["IDR", ...issued.map((invoice) => invoice.currency)])]
    .map((currency) => {
      const rows = issued.filter((invoice) => invoice.currency === currency);
      return {
        currency,
        paid: rows.reduce((sum, invoice) => sum + invoice.balance.paidAmount, 0),
        open: rows.reduce((sum, invoice) => sum + invoice.balance.remainingAmount, 0),
      };
    })
    .filter((row, _index, all) => all.length === 1 || row.paid + row.open > 0);
  const { id: clientId, name, company, email, phone, leadSource, notes } = client;

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title={client.name}
        subtitle={client.company ?? undefined}
        back={{ href: "/clients", label: "Kembali ke daftar klien" }}
        actions={<ClientActions client={{ id: clientId, name, company, email, phone, leadSource, notes }} />}
      />
      <div className="mx-auto grid w-full max-w-7xl gap-x-12 gap-y-10 px-4 py-6 @lg:px-6 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <aside aria-label="Ringkasan klien" className="min-w-0 space-y-6 @4xl:col-start-2 @4xl:row-start-1">
          {totals.map((row) => (
            <div key={row.currency}>
              <p className="text-sm text-brand-muted">Sudah dibayar</p>
              <p className="text-2xl font-bold tabular-nums text-brand-text">{formatCurrency(row.paid, row.currency)}</p>
              <p className="text-sm text-brand-muted">
                {row.open > 0 ? `Masih ada tagihan ${formatCurrency(row.open, row.currency)}` : "Tidak ada tagihan terbuka"}
              </p>
            </div>
          ))}
          {whatsappNumber(client.phone) && (
            <a
              href={whatsappUrl(client.phone, "")}
              target="_blank"
              rel="noreferrer"
              className={buttonClass({ variant: "outline", className: "w-full" })}
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              Buka WhatsApp
            </a>
          )}
          <dl className="space-y-3 border-t border-brand-border pt-5 text-sm">
            {[
              ["Telepon", client.phone],
              ["Email", client.email],
              ["Kenal dari", client.leadSource],
              ["Catatan", client.notes],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-brand-muted">{label}</dt>
                <dd className="whitespace-pre-wrap break-words text-brand-text">{value || "Belum diisi"}</dd>
              </div>
            ))}
          </dl>
        </aside>

        <div className="min-w-0 space-y-10 @4xl:col-start-1 @4xl:row-start-1">
          <section>
            <div className="mb-1 flex items-center justify-between gap-3">
              <h2 className="font-serif text-xl font-bold text-brand-text">Proyek</h2>
              <LinkButton href={`/projects?action=new&clientId=${client.id}`} size="sm" variant="outline">
                  Buat proyek
                </LinkButton>
            </div>
            {client.projects.length === 0 ? (
              <p className="py-4 text-sm text-brand-muted">Belum ada proyek untuk klien ini.</p>
            ) : (
              <ul className="divide-y divide-brand-border">
                {client.projects.map((project) => (
                  <li key={project.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                    <div className="min-w-0">
                      <Link
                        href={`/projects/${project.id}`}
                        className="break-words font-medium text-brand-text underline-offset-4 hover:text-brand-primary hover:underline"
                      >
                        {project.name}
                      </Link>
                      <p className="text-sm text-brand-muted">
                        {project.deadline ? `Tenggat ${formatDate(project.deadline)}` : "Tenggat belum diatur"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums text-brand-text">{formatCurrency(project.value, project.currency)}</p>
                      <Badge tone={PROJECT_STATUS_MAP[project.status].tone}>{PROJECT_STATUS_MAP[project.status].label}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="font-serif text-xl font-bold text-brand-text">Invoice</h2>
            <InvoiceRows invoices={invoices} empty="Belum ada invoice untuk klien ini." />
          </section>
          {client.proposals.length > 0 && (
            <section>
              <h2 className="font-serif text-xl font-bold text-brand-text">Proposal</h2>
              <ul className="divide-y divide-brand-border">
                {client.proposals.map((proposal) => (
                  <li key={proposal.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium text-brand-text">{proposal.title}</p>
                      <p className="text-sm text-brand-muted">Dibuat {formatDate(proposal.createdAt)}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums text-brand-text">{formatCurrency(proposal.total, proposal.currency)}</p>
                      <Badge tone={PROPOSAL_STATUS_MAP[proposal.status].tone}>{PROPOSAL_STATUS_MAP[proposal.status].label}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
