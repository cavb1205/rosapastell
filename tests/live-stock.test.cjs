const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const woo = { getWooAuthHeader: () => 'Basic synthetic' };
function load(fetch) {
  return harness({ fetch, AbortSignal }, { '@/lib/woocommerce': woo })('src/lib/live-stock.ts');
}
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const variable = { id: 7, status: 'publish', type: 'variable', stock_status: 'instock', stock_quantity: null };
const variations = [{ id: 71, stock_status: 'instock', stock_quantity: 3 }, { id: 72, stock_status: 'outofstock', stock_quantity: 0 }];

function wooFake() {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url, options });
    await new Promise((r) => setTimeout(r, 5));
    return url.includes('/variations') ? json(variations) : json(variable);
  };
  return { calls, fetch };
}

test('simultaneous visitors share one WordPress read per product', async () => {
  const { calls, fetch } = wooFake();
  const { getLiveStock } = load(fetch);
  const results = await Promise.all(Array.from({ length: 50 }, () => getLiveStock(7)));
  assert.equal(calls.length, 2); // forma (en caché de datos) + variaciones, una sola vez
  assert.deepEqual(results[49].variations.map((v) => v.stock_quantity), [3, 0]);
  assert.ok(calls.every(({ url }) => url.includes('_fields=')));
});

test('only the stock read is fresh; type and publication come from the tagged data cache', async () => {
  const { calls, fetch } = wooFake();
  const { getLiveStock } = load(fetch);
  const stock = await getLiveStock(7);
  const [shape, fresh] = calls;
  assert.match(shape.url, /products\/7\?_fields=id,status,type$/);
  assert.equal(shape.options.next.tags[0], 'product-id:7');
  assert.equal(shape.options.cache, undefined);
  assert.match(fresh.url, /products\/7\/variations/);
  assert.equal(fresh.options.cache, 'no-store');
  assert.equal(stock.stock_status, 'instock'); // derivado: hay una talla disponible
});

test('a recent read is reused for a few seconds, then refreshed', async () => {
  const { calls, fetch } = wooFake();
  const { getLiveStock } = load(fetch);
  await getLiveStock(7);
  await getLiveStock(7, Date.now() + 3_000);
  assert.equal(calls.length, 2);
  await getLiveStock(7, Date.now() + 6_000);
  assert.equal(calls.length, 4);
});

test('drafts and missing products are not exposed', async () => {
  const { getLiveStock, LiveStockNotFound } = load(async () => json({ ...variable, status: 'draft' }));
  await assert.rejects(getLiveStock(7), LiveStockNotFound);
  const soldOut = load(async (url) => url.includes('/variations') ? json(variations.map((v) => ({ ...v, stock_status: 'outofstock', stock_quantity: 0 }))) : json(variable));
  assert.equal((await soldOut.getLiveStock(7)).stock_status, 'outofstock');
  const variation = load(async () => json({ ...variable, type: 'variation' }));
  await assert.rejects(variation.getLiveStock(71), variation.LiveStockNotFound);
  const missing = load(async () => json({ code: 'woocommerce_rest_product_invalid_id' }, 404));
  await assert.rejects(missing.getLiveStock(8), missing.LiveStockNotFound);
});

test('a failed read is not cached and is not reported as out of stock', async () => {
  let fail = true;
  const { getLiveStock } = load(async (url) => {
    if (fail) return json({}, 503);
    return url.includes('/variations') ? json(variations) : json(variable);
  });
  await assert.rejects(getLiveStock(7));
  fail = false;
  assert.equal((await getLiveStock(7)).variations.length, 2);
});

test('malformed stock rows are rejected', async () => {
  const { getLiveStock } = load(async (url) => url.includes('/variations') ? json([{ id: 71, stock_status: 'maybe' }]) : json(variable));
  await assert.rejects(getLiveStock(7));
});

test('simple products return their own stock without a variations read', async () => {
  const calls = [];
  const { getLiveStock } = load(async (url, options = {}) => { calls.push(options); return json({ ...variable, type: 'simple', stock_quantity: 4 }); });
  const stock = await getLiveStock(7);
  assert.equal(stock.stock_quantity, 4);
  assert.equal(stock.variations.length, 0);
  assert.equal(calls.filter((o) => o.cache === 'no-store').length, 1);
});

const merge = harness()('src/lib/live-stock-merge.ts');
const page = [
  { id: 71, stock_status: 'instock', stock_quantity: 10, price: '50000' },
  { id: 72, stock_status: 'instock', stock_quantity: 5, price: '50000' },
  { id: 73, stock_status: 'instock', stock_quantity: 2, price: '50000' },
];
const live = { id: 7, stock_status: 'instock', stock_quantity: null, variations };

test('live stock replaces only stock fields of the cached page', () => {
  const out = merge.withLiveVariations(page, live, 7);
  assert.deepEqual(out.map((v) => [v.stock_status, v.stock_quantity]), [['instock', 3], ['outofstock', 0], ['instock', 2]]);
  assert.equal(out[0].price, '50000');
});

test('live stock for another product, or none yet, leaves the page as is', () => {
  assert.equal(merge.withLiveVariations(page, live, 8), page);
  assert.equal(merge.withLiveVariations(page, null, 7), page);
  const product = { id: 7, stock_status: 'instock', stock_quantity: 9, name: 'x' };
  assert.equal(merge.withLiveProduct(product, null), product);
  assert.equal(merge.withLiveProduct(product, { ...live, stock_status: 'outofstock', stock_quantity: 0 }).stock_status, 'outofstock');
  assert.equal(merge.withLiveProduct(product, live).stock_quantity, 9); // variable: el padre conserva su cantidad
});
