import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { assertTestDatabase } from '../helpers/database';

test('Supabase API roles cannot reach any table, and the app still can', async () => {
  assertTestDatabase();
  const url = new URL(process.env.DATABASE_URL!);
  const schema = 'data_api_' + randomUUID().replaceAll('-', '');
  url.searchParams.set('schema', schema);
  const env = { ...process.env, DATABASE_URL: url.href, DIRECT_URL: url.href };
  const db = new PrismaClient({ datasourceUrl: url.href });
  const created: string[] = [];
  try {
    for (const role of ['anon', 'authenticated']) {
      const found = await db.$queryRaw<unknown[]>`SELECT 1 FROM pg_roles WHERE rolname = ${role}`;
      if (found.length) continue;
      await db.$executeRawUnsafe(`CREATE ROLE ${role} NOLOGIN`);
      created.push(role);
    }
    // Same starting point as a Supabase project: the API roles get every new table.
    await db.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA "${schema}" TO anon, authenticated`);
    await db.$executeRawUnsafe(`ALTER DEFAULT PRIVILEGES IN SCHEMA "${schema}" GRANT ALL ON TABLES TO anon, authenticated`);
    execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], { env, stdio: 'pipe' });
    await db.$executeRawUnsafe('CREATE TABLE "Later" (id INT)');

    const tables = await db.$queryRaw<{ name: string; rls: boolean; open: boolean }[]>`
      SELECT c.relname::text AS name, c.relrowsecurity AS rls,
             bool_or(has_table_privilege(r.rolname, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')) AS open
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN pg_roles r
       WHERE n.nspname = ${schema} AND c.relkind = 'r' AND r.rolname IN ('anon', 'authenticated')
       GROUP BY 1, 2`;
    assert.ok(tables.some(({ name }) => name === 'Invoice'));
    assert.deepEqual(tables.filter(({ open }) => open), []);
    assert.deepEqual(tables.filter(({ name, rls }) => !rls && name !== 'Later'), []);

    await assert.rejects(db.$transaction([
      db.$executeRawUnsafe('SET LOCAL ROLE anon'),
      db.$queryRawUnsafe('SELECT * FROM "Client"'),
    ]), /permission denied/);

    await db.client.create({ data: { name: 'Owner access' } });
    assert.equal(await db.client.count(), 1);
  } finally {
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    for (const role of created) {
      await db.$executeRawUnsafe(`DROP OWNED BY ${role}`);
      await db.$executeRawUnsafe(`DROP ROLE ${role}`);
    }
    await db.$disconnect();
  }
});
