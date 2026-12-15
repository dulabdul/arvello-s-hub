import assert from 'node:assert/strict';
import test from 'node:test';
import { assertTestDatabase } from '../helpers/database';

test('can read a synthetic client back from PostgreSQL', async (t) => {
  assertTestDatabase();
  const { prisma } = await import('../../lib/db/prisma');
  t.after(() => prisma.$disconnect());

  const data = { name: 'Test Client', email: 'client@example.test' };
  const { id } = await prisma.client.create({ data });
  try {
    const client = await prisma.client.findUniqueOrThrow({
      where: { id },
      select: { name: true, email: true },
    });
    assert.deepEqual(client, data);
  } finally {
    await prisma.client.delete({ where: { id } });
  }
});
