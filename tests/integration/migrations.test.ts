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
        run('db','execute','--schema','prisma/schema.prisma','--file','prisma/migrations/0_init/migration.sql');
        run('migrate','resolve','--applied','0_init');
        await db.$executeRawUnsafe('ALTER TABLE "Domain" ADD COLUMN "registrar" TEXT, ADD COLUMN "expiresAt" TIMESTAMP(3), ALTER COLUMN "projectId" DROP NOT NULL');
        await db.$executeRawUnsafe(`INSERT INTO "Domain" (id, name, registrar, "expiresAt","updatedAt") VALUES ('old','old.test','Example','2027-02-01',now())`);
      }
      run('migrate','deploy');
      run('migrate','deploy');
      run('migrate','status');
      run('migrate','diff','--from-schema-datasource','prisma/schema.prisma','--to-schema-datamodel','prisma/schema.prisma','--exit-code');
      const domain = mode === 'legacy'
        ? await db.domain.findUniqueOrThrow({where:{id:'old'}})
        : await db.domain.create({data:{name:'new.test', registrar:'Example', expiresAt:new Date('2027-02-01')}});
      assert.equal(domain.registrar, 'Example');
      assert.equal(domain.expiresAt?.toISOString(), '2027-02-01T00:00:00.000Z');
      await db.domainReminderLog.create({data:{domainId:domain.id,expiresAt:domain.expiresAt!,threshold:3}});
      assert.equal(await db.domainReminderLog.count(), 1);
    } finally {
      await db.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
      await db.$disconnect();
    }
  });
}
