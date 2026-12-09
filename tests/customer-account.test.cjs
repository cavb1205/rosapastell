/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

function load(rows, seen = []) {
  const fetch = async url => { seen.push(url); return { ok: true, json: async () => rows }; };
  return harness({ fetch }, { '@/lib/woocommerce': { getWooAuthHeader: () => 'Basic synthetic' } })('src/lib/customer-account.ts');
}

test('searches every role, so wholesale accounts are found', async () => {
  const seen = [];
  const { findStoreAccountByEmail } = load([{ id: 7, email: 'Ana@Example.com', role: 'mayorista' }], seen);
  assert.equal((await findStoreAccountByEmail('ana@example.com')).id, 7);
  assert.match(seen[0], /\/wc\/v3\/customers\?role=all&email=ana%40example\.com$/);
});

test('never returns staff accounts or a different email', async () => {
  const { findStoreAccountByEmail } = load([
    { id: 1, email: 'a@b.co', role: 'administrator' },
    { id: 2, email: 'a@b.co', role: 'shop_manager' },
    { id: 3, email: 'a@b.co', role: 'yith_pos_manager' },
    { id: 4, email: 'xa@b.co', role: 'customer' },
  ]);
  assert.equal(await findStoreAccountByEmail('a@b.co'), null);
});

test('retail customers still work', async () => {
  const { findStoreAccountByEmail } = load([{ id: 9, email: 'c@d.co', role: 'customer' }]);
  assert.equal((await findStoreAccountByEmail('c@d.co')).id, 9);
});

test('fails loudly on API errors or invalid shapes', async () => {
  const errLoad = res => harness({ fetch: async () => res }, { '@/lib/woocommerce': { getWooAuthHeader: () => 'x' } })('src/lib/customer-account.ts');
  for (const res of [{ ok: false, status: 401 }, { ok: true, json: async () => ({ code: 'x' }) }]) {
    const { findStoreAccountByEmail, AccountLookupError } = errLoad(res);
    await assert.rejects(findStoreAccountByEmail('a@b.co'), AccountLookupError);
  }
});
