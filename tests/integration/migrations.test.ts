import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { assertTestDatabase } from '../helpers/database';

for (const mode of ['fresh', 'legacy']) {
  test('migration ' + mode, async () => {
    assertTestDatabase();
    const url = new URL(process.env.DATABASE_URL!);
    const schema = 'migration_' + randomUUID().replaceAll('-', '');
    url.searchParams.set('schema', schema);
    const env = { ...process.env, DATABASE_URL: url.href, DIRECT_URL: url.href };
    const db = new PrismaClient({ datasourceUrl: url.href });
    const run = (...args: string[]) => execFileSync('node_modules/.bin/prisma', args, { env, stdio: 'pipe' });
    try {
      if (mode === 'legacy') {
        await db.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
        run('db', 'execute', '--schema', 'prisma/schema.prisma', '--file', 'prisma/migrations/0_init/migration.sql');
        run('migrate', 'resolve', '--applied', '0_init');
        await db.$executeRawUnsafe('ALTER TABLE "Domain" ADD COLUMN "registrar" TEXT, ADD COLUMN "expiresAt" TIMESTAMP(3), ALTER COLUMN "projectId" DROP NOT NULL');
        await db.$executeRawUnsafe(`INSERT INTO "Domain" (id, name, registrar, "expiresAt","updatedAt") VALUES ('old','old.test','Example','2027-02-01',now())`);

        // Seed legacy PAID invoice + linked transaction
        await db.$executeRawUnsafe(`INSERT INTO "Client" (id, name, email, "updatedAt") VALUES ('c1', 'Legacy Client', 'legacy@example.test', now())`);
        await db.$executeRawUnsafe(`INSERT INTO "Project" (id, "clientId", name, "updatedAt") VALUES ('p1', 'c1', 'Legacy Project', now())`);
        await db.$executeRawUnsafe(`INSERT INTO "Invoice" (id, "projectId", "clientId", number, items, subtotal, total, currency, status, "dueDate", "paidAt", "updatedAt") VALUES ('inv1', 'p1', 'c1', 'INV-OLD-1', '[]'::jsonb, 2000000, 2000000, 'IDR', 'PAID', now(), '2026-12-01T00:00:00Z', now())`);
        await db.$executeRawUnsafe(`INSERT INTO "Transaction" (id, type, amount, category, "invoiceId", date, "updatedAt") VALUES ('tx1', 'INCOME', 2000000, 'Pembayaran Invoice', 'inv1', '2026-12-01T00:00:00Z', now())`);
      }

      run('migrate', 'deploy');
      run('migrate', 'deploy');
      run('migrate', 'status');
      run('migrate', 'diff', '--from-schema-datasource', 'prisma/schema.prisma', '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code');

      const domain = mode === 'legacy'
        ? await db.domain.findUniqueOrThrow({ where: { id: 'old' } })
        : await db.domain.create({ data: { name: 'new.test', registrar: 'Example', expiresAt: new Date('2027-02-01') } });
      assert.equal(domain.registrar, 'Example');
      assert.equal(domain.expiresAt?.toISOString(), '2027-02-01T00:00:00.000Z');
      await db.domainReminderLog.create({ data: { domainId: domain.id, expiresAt: domain.expiresAt!, threshold: 3 } });
      assert.equal(await db.domainReminderLog.count(), 1);

      if (mode === 'legacy') {
        const legacyTx = await db.transaction.findUniqueOrThrow({ where: { id: 'tx1' } });
        assert.equal(legacyTx.paymentKey, 'legacy:inv1'.replace('inv1', 'tx1'));
        assert.equal(legacyTx.amount, 2000000);
        assert.equal(legacyTx.currency, 'IDR');
        assert.equal(legacyTx.date.toISOString(), '2026-12-01T00:00:00.000Z');
      }

      // Verify multiple receipts per invoice are allowed after migration
      const c2 = await db.client.create({ data: { name: 'Multi Client' } });
      const p2 = await db.project.create({ data: { clientId: c2.id, name: 'Multi Project' } });
      const inv2 = await db.invoice.create({
        data: {
          clientId: c2.id,
          projectId: p2.id,
          number: 'INV-MULTI-1',
          items: [],
          subtotal: 2000000,
          total: 2000000,
          currency: 'IDR',
          status: 'UNPAID',
          dueDate: new Date('2027-01-10T00:00:00Z'),
        },
      });
      await db.transaction.create({
        data: { invoiceId: inv2.id, type: 'INCOME', amount: 500000, currency: 'IDR', category: 'Pembayaran Invoice', paymentKey: randomUUID() },
      });
      await db.transaction.create({
        data: { invoiceId: inv2.id, type: 'INCOME', amount: 1500000, currency: 'IDR', category: 'Pembayaran Invoice', paymentKey: randomUUID() },
      });
      assert.equal(await db.transaction.count({ where: { invoiceId: inv2.id } }), 2);
    } finally {
      await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
      await db.$disconnect();
    }
  });
}

test('migration rejects ambiguous legacy currency mismatch', async () => {
  assertTestDatabase();
  const url = new URL(process.env.DATABASE_URL!);
  const schema = 'migration_ambig_' + randomUUID().replaceAll('-', '');
  url.searchParams.set('schema', schema);
  const env = { ...process.env, DATABASE_URL: url.href, DIRECT_URL: url.href };
  const db = new PrismaClient({ datasourceUrl: url.href });
  const run = (...args: string[]) => execFileSync('node_modules/.bin/prisma', args, { env, stdio: 'pipe' });
  try {
    await db.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
    run('db', 'execute', '--schema', 'prisma/schema.prisma', '--file', 'prisma/migrations/0_init/migration.sql');
    run('migrate', 'resolve', '--applied', '0_init');
    await db.$executeRawUnsafe('ALTER TABLE "Domain" ADD COLUMN "registrar" TEXT, ADD COLUMN "expiresAt" TIMESTAMP(3), ALTER COLUMN "projectId" DROP NOT NULL');
    await db.$executeRawUnsafe(`INSERT INTO "Client" (id, name, email, "updatedAt") VALUES ('c1', 'Bad Client', 'bad@example.test', now())`);
    await db.$executeRawUnsafe(`INSERT INTO "Project" (id, "clientId", name, "updatedAt") VALUES ('p1', 'c1', 'Bad Project', now())`);
    await db.$executeRawUnsafe(`INSERT INTO "Invoice" (id, "projectId", "clientId", number, items, subtotal, total, currency, status, "dueDate", "updatedAt") VALUES ('inv1', 'p1', 'c1', 'INV-BAD-1', '[]'::jsonb, 100, 100, 'USD', 'PAID', now(), now())`);
    await db.$executeRawUnsafe(`INSERT INTO "Transaction" (id, type, amount, category, "invoiceId", date, "updatedAt") VALUES ('tx1', 'INCOME', 100, 'Pembayaran Invoice', 'inv1', now(), now())`);
    await db.$executeRawUnsafe(`ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'IDR'`);
    run('migrate', 'resolve', '--applied', '202612160001_align_domain');
    run('migrate', 'resolve', '--applied', '202612160002_operations');

    assert.throws(() => run('migrate', 'deploy'));
  } finally {
    await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await db.$disconnect();
  }
});
