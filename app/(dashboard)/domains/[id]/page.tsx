import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DnsRecords } from "@/components/modules/DnsRecords";
import { Topbar } from "@/components/modules/Topbar";
import { formatDate } from "@/lib/dates";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "DNS domain" };

export default async function DomainPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const domain = await prisma.domain.findUnique({
    where: { id },
    select: { id: true, name: true, expiresAt: true, registrar: true },
  });
  if (!domain) notFound();

  return (
    <div className="flex min-h-dvh flex-col">
      <Topbar
        title={domain.name}
        subtitle={[domain.registrar, domain.expiresAt && `berakhir ${formatDate(domain.expiresAt)}`].filter(Boolean).join(", ") || undefined}
        back={{ href: "/domains", label: "Kembali ke daftar domain" }}
      />
      <DnsRecords domainId={domain.id} domainName={domain.name} />
    </div>
  );
}
