/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner CJS harness. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const plain = value => JSON.parse(JSON.stringify(value));
const sizes = [
  ['10', '10'], ['4', '4'], ['34-35', '34/35'], ['18-meses', '18 meses'], ['l', 'L'], ['l-xl', 'L-XL'], ['m', 'M'], ['s', 'S'],
  ['snoopy', 'Snoopy'], ['mucho-amor', 'Mucho Amor'], ['unica', 'Única'], ['xl', 'XL'], ['xxl', 'XXL'], ['xs', 'XS'],
].map(([slug, name]) => ({ slug, name }));
const index = {
  sizes,
  products: [
    { id: 30, categories: [1], sizes: ['m', 'xl', 'snoopy', '10'] },
    { id: 20, categories: [1, 2], sizes: ['m', 'unica', '4', 'l-xl', 'l', 'xxl', '18-meses', '34-35'] },
    { id: 10, categories: [2], sizes: ['s', 'mucho-amor'] },
  ],
};
const lib = harness()('src/lib/size-index.ts');

test('a category only offers real sizes that are in stock there, in display order', () => {
  assert.deepEqual(plain(lib.availableSizes(index, 1)).map(s => s.name),
    ['M', 'L', 'L-XL', 'XL', 'XXL', 'Única', '18 meses', '4', '10', '34/35']);
  assert.ok(!plain(lib.availableSizes(index, 1)).some(s => ['S', 'XS', 'Snoopy'].includes(s.name)));
  assert.deepEqual(plain(lib.availableSizes(index, 99)), []);
});

test('the URL size matches by name or slug, ignoring case and accents', () => {
  for (const value of ['M', 'm', ' m ']) assert.equal(lib.findSize(index, value).slug, 'm');
  for (const value of ['Única', 'unica', 'ÚNICA']) assert.equal(lib.findSize(index, value).slug, 'unica');
  assert.equal(lib.findSize(index, '34/35').slug, '34-35');
  assert.equal(lib.findSize(index, 'no existe'), null);
});

test('filtered products are those of the category with stock in that size, in a stable order', () => {
  assert.deepEqual(plain(lib.productIdsWithSize(index, 1, 'm')), [20, 30]);
  assert.deepEqual(plain(lib.productIdsWithSize(index, 2, 'm')), [20]);
  assert.deepEqual(plain(lib.productIdsWithSize(index, 1, 's')), []);
});

test('an unexpected response is an error, never "nothing in stock"', () => {
  for (const bad of [null, [], {}, { sizes: [] }, { sizes: [{}], products: [] }, { sizes: [], products: [{ id: 'x' }] }]) {
    assert.throws(() => lib.parseSizeIndex(bad), /inválido/);
  }
  assert.deepEqual(plain(lib.parseSizeIndex(index)), index);
});

test('the index is one shared cache entry that stock webhooks refresh', async () => {
  const calls = [];
  const load = harness({ AbortSignal, fetch: async (url, options) => { calls.push({ url, options }); return Response.json(index); } });
  await load('src/lib/woocommerce.ts').getSizeIndex();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://example.invalid/wp-json/wc/v3/rp-catalog/sizes');
  assert.deepEqual(plain(calls[0].options.next), { revalidate: 30, tags: ['catalog-products'] });
});
