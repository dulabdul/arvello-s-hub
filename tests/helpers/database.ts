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
