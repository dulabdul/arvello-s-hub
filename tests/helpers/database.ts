import { prisma } from "../../lib/db/prisma";

export function assertTestDatabase(
  database = process.env.DATABASE_URL,
  direct = process.env.DIRECT_URL,
) {
  if (!database || !direct || database !== direct) {
    throw new Error('Tests require matching DATABASE_URL and DIRECT_URL');
  }

  const url = new URL(database);
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    url.hostname !== '127.0.0.1' ||
    url.pathname !== '/fh_test' ||
    url.search || url.hash
  ) {
    throw new Error('Tests require PostgreSQL on 127.0.0.1 with database fh_test');
  }
}

/** Projects and invoices block deleting their client, so they go first. */
export async function removeClients(ids: string[]) {
  const where = { clientId: { in: ids } };
  await prisma.transaction.deleteMany({ where: { invoice: where } });
  await prisma.invoice.deleteMany({ where });
  await prisma.proposal.deleteMany({ where });
  await prisma.project.deleteMany({ where });
  await prisma.client.deleteMany({ where: { id: { in: ids } } });
}
