/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const products = [
  { id: 1, images: [{ src: 'https://x/1.jpg' }], price: '32000', regular_price: '32000' },
  { id: 2, images: [], price: '32000', regular_price: '32000' },
  { id: 3, images: [{ src: 'https://x/3.jpg' }], price: '0', regular_price: '' },
];

test('local inventory lists in-stock feed products at the Google store code', async () => {
  const load = harness({}, {
    '@/lib/woocommerce': { getProducts: async () => ({ data: products, totalPages: 1 }) },
  });
  const { GET } = load('src/app/local-inventory.xml/route.ts');
  const { STORE_LOCATION } = load('src/lib/constants.ts');
  const xml = await (await GET()).text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  assert.equal(items.length, 1, 'products without image or price are left out, as in /feed.xml');
  assert.match(items[0], /<g:id>1<\/g:id>/);
  assert.match(items[0], new RegExp(`<g:store_code>${STORE_LOCATION.googleStoreCode}</g:store_code>`));
  assert.match(items[0], /<g:availability>in_stock<\/g:availability>/);
});
