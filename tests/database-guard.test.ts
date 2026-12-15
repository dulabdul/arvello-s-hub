import assert from 'node:assert/strict';
import test from 'node:test';
import { assertTestDatabase } from './helpers/database';

const local = 'postgresql://postgres:postgres@127.0.0.1:5432/fh_test';

test('only allows the isolated PostgreSQL database for both connections', () => {
  assert.doesNotThrow(() => assertTestDatabase(local, local));
  for (const unsafe of [
    '',
    local.replace('127.0.0.1', 'remote.example'),
    local.replace('fh_test', 'production'),
    local + '?host=remote.example',
  ]) {
    assert.throws(() => assertTestDatabase(unsafe, local));
    assert.throws(() => assertTestDatabase(local, unsafe));
    assert.throws(() => assertTestDatabase(unsafe, unsafe));
  }
});
