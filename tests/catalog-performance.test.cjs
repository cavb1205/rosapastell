/* eslint-disable @typescript-eslint/no-require-imports -- Node test runner CJS harness. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const crypto = require('node:crypto');

function load(file, bindings = {}) {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  vm.runInNewContext(source, {
    exports, Buffer, URLSearchParams, URL, console, AbortSignal,
    process: { env: {
      WOOCOMMERCE_URL: 'https://example.invalid',
      WOOCOMMERCE_CONSUMER_KEY: 'synthetic-key',
      WOOCOMMERCE_CONSUMER_SECRET: 'synthetic-secret',
      WOOCOMMERCE_WEBHOOK_SECRET: 'synthetic-webhook',
    } },
    ...bindings,
  });
  return exports;
}

function wooHarness() {
  const calls = [];
  const cache = load('src/lib/catalog-cache.ts');
  const woo = load('src/lib/woocommerce.ts', {
    require: id => id.endsWith('catalog-cache') ? cache : { WHOLESALE_ROLES: ['mayorista'] },
    fetch: async (url, options) => {
      calls.push({ url, options });
      return { ok: true, headers: new Headers({ 'x-wp-totalpages': '1', 'x-wp-total': '1' }),
        json: async () => url.includes('store-status') ? { paused: true, message: 'QA' } : [{ id: 1 }] };
    },
  });
  return { woo, calls };
}

test('public catalog reads have bounded revalidation and invalidation tags', async () => {
  const { woo, calls } = wooHarness();
  await woo.getProducts({ orderby: 'date', order: 'desc' });
  await woo.getCategories();
  await woo.getCategoryBySlug('qa');
  await woo.getProductBySlug('Ni%C3%B1a-QA');
  await woo.getProductVariations(7);
  const expected = [
    [30, ['catalog-products']],
    [60, ['catalog-categories']],
    [60, ['catalog-categories']],
    [86400, ['product-slug:niña-qa']],
    [86400, ['product-id:7']],
  ];
  assert.equal(calls.length, expected.length);
  for (const [index, { url, options }] of calls.entries()) {
    assert.equal(options.next.revalidate, expected[index][0]);
    assert.deepEqual(Array.from(options.next.tags), expected[index][1]);
    assert.equal(options.cache, undefined);
    assert.ok(options.headers.Authorization.startsWith('Basic '));
    assert.ok(!url.includes('synthetic-secret'));
  }
  assert.match(calls[0].url, /orderby=date&order=desc/);
});

test('product page data never carries a listing tag that webhooks invalidate', async () => {
  const { woo, calls } = wooHarness();
  await woo.getProductBySlug('qa');
  await woo.getProductVariations(1);
  await woo.getUnavailableProductRedirect('qa');
  await woo.getProducts({ include: '1,2', per_page: 4 }, { revalidate: 604800, tags: [] });
  for (const { options } of calls) {
    assert.ok(options.next.revalidate >= 86400);
    for (const tag of options.next.tags) {
      assert.ok(!['catalog-products', 'catalog-categories'].includes(tag), tag);
    }
  }
});

test('order webhooks resolve product slugs with a fresh, bounded read', async () => {
  const { woo, calls } = wooHarness();
  const slugs = await woo.getProductSlugsByIds([5, 5, 0, -1, 9]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.next, undefined);
  assert.ok(calls[0].options.signal);
  const params = new URL(calls[0].url).searchParams;
  assert.equal(params.get('include'), '5,9');
  assert.equal(params.get('_fields'), 'id,slug');
  assert.equal(slugs.size, 0); // la respuesta sintética no trae slug
  assert.equal((await woo.getProductSlugsByIds([])).size, 0);
  assert.equal(calls.length, 1);
});

test('order reads and mutations never inherit the catalog cache', async () => {
  const { woo, calls } = wooHarness();
  await woo.getOrder(1, true);
  await woo.createOrder({ line_items: [] }, 'qa-idempotency');
  await woo.getPaymentReadiness(1, 'qa-order-key');
  await woo.applyWompiPayment(1, { status: 'APPROVED' });
  await woo.updateOrderStatus(1, 'pending');
  await woo.updateOrder(1, { status: 'pending' });
  for (const { options } of calls) {
    assert.equal(options.next, undefined);
    assert.notEqual(options.cache, 'force-cache');
  }
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[1].options.headers['X-RP-Checkout-Key'], 'qa-idempotency');
  assert.equal(calls[2].options.cache, 'no-store');
  assert.equal(calls[3].options.cache, 'no-store');
});

test('catalog requests exclude plugin payloads but preserve wholesale metadata and variants', async () => {
  const { woo, calls } = wooHarness();
  await woo.getProducts();
  await woo.getProductBySlug('qa');
  await woo.getProductVariations(1);
  for (const { url } of calls) {
    const fields = new URL(url).searchParams.get('_fields').split(',');
    assert.ok(fields.includes('meta_data'));
    assert.ok(fields.includes('attributes'));
    assert.ok(fields.includes('stock_quantity'));
    assert.ok(!fields.includes('yoast_head'));
  }
});

test('bulk consumers can request small payloads with their own revalidation interval', async () => {
  const { woo, calls } = wooHarness();
  await woo.getProducts({ per_page: 100, _fields: 'slug,date_modified' }, { revalidate: 3600 });
  assert.equal(new URL(calls[0].url).searchParams.get('_fields'), 'slug,date_modified');
  assert.equal(calls[0].options.next.revalidate, 3600);
  assert.equal(calls[0].options.next.tags[0], 'catalog-products');
});

test('checkout always obtains a fresh store pause status', async () => {
  const { woo, calls } = wooHarness();
  assert.equal((await woo.getStoreStatus({ fresh: true })).paused, true);
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.next, undefined);
});

function revalidationHarness(slugLookup) {
  const calls = [];
  const cache = load('src/lib/catalog-cache.ts');
  const mod = load('src/lib/catalog-revalidation.ts', {
    require: id => {
      if (id === 'next/cache') return {
        revalidateTag: (...args) => calls.push(['tag', ...args]),
        revalidatePath: (...args) => calls.push(['path', ...args]),
      };
      if (id.endsWith('woocommerce')) return { getProductSlugsByIds: slugLookup };
      return cache;
    },
  });
  return { mod, calls };
}

test('listing invalidation is stale-while-revalidate, never a blocking purge', () => {
  const { mod, calls } = revalidationHarness();
  mod.revalidateListings();
  assert.equal(JSON.stringify(calls), JSON.stringify([
    ['tag', 'catalog-products', 'max'], ['tag', 'catalog-categories', 'max'],
  ]));
});

test('order invalidation refreshes only the products in the order, in the background', async () => {
  const asked = [];
  const { mod, calls } = revalidationHarness(async ids => {
    asked.push(ids);
    return new Map([[11, 'pijama-qa'], [12, 'ni%c3%b1a-qa']]);
  });
  await mod.revalidateOrderStock([{ product_id: 11, variation_id: 21 }, { product_id: 12 }, { product_id: 11 }]);
  assert.deepEqual(asked, [[11, 12, 11]]);
  // El stock mostrado llega al día por /api/stock; un pedido mayorista en pleno
  // lanzamiento no debe dejar a los siguientes visitantes esperando a WordPress.
  const background = calls.filter(([kind, name, profile]) => kind === 'tag' && profile === 'max' && name.startsWith('product-')).map(c => c[1]);
  assert.deepEqual(background, ['product-slug:pijama-qa', 'product-slug:niña-qa', 'product-id:11', 'product-id:12']);
  assert.ok(!calls.some(c => c[2]?.expire === 0));
  assert.deepEqual(calls.filter(c => c[0] === 'path'), []);
  assert.ok(calls.some(c => c[1] === 'catalog-products' && c[2] === 'max'));
  assert.ok(!calls.some(c => c[1] === 'catalog-products' && c[2]?.expire === 0));
});

test('a product edit in the admin is visible to the next visitor', () => {
  const { mod, calls } = revalidationHarness();
  mod.revalidateProducts({ slugs: ['pijama-qa'], ids: [11] });
  assert.equal(JSON.stringify(calls), JSON.stringify([
    ['tag', 'product-slug:pijama-qa', { expire: 0 }], ['path', '/producto/pijama-qa'], ['tag', 'product-id:11', { expire: 0 }],
  ]));
});

test('order invalidation survives a failed slug lookup and skips empty orders', async () => {
  const failing = revalidationHarness(async () => { throw new Error('WordPress caído'); });
  const errors = console.error;
  console.error = () => {};
  try {
    await failing.mod.revalidateOrderStock([{ product_id: 11 }]);
  } finally {
    console.error = errors;
  }
  assert.ok(failing.calls.some(c => c[1] === 'product-id:11'));
  const empty = revalidationHarness(async () => assert.fail('No debe consultar WordPress sin productos'));
  await empty.mod.revalidateOrderStock(undefined);
  assert.equal(empty.calls.length, 2);
});

test('active order webhook invalidates stock even without email or on repeated status', async () => {
  let invalidations = 0;
  let emails = 0;
  const { POST } = load('src/app/api/webhooks/woocommerce/route.ts', {
    setInterval: () => {},
    require: id => {
      if (id === 'next/server') return { NextResponse: Response };
      if (id === 'crypto') return crypto;
      if (id.endsWith('catalog-revalidation')) return { revalidateOrderStock: async () => invalidations++ };
      if (id.endsWith('/email')) return { sendEmail: async () => emails++ };
      if (id.endsWith('formatters')) return { formatPrice: String };
      return {};
    },
  });
  const raw = JSON.stringify({ id: 1, number: '1', status: 'pending', total: '1', billing: { email: 'qa@example.invalid' }, shipping: {} });
  const request = () => ({ text: async () => raw, nextUrl: new URL('https://example.invalid'), headers: new Headers({
    'x-wc-webhook-topic': 'order.updated',
    'x-wc-webhook-signature': crypto.createHmac('sha256', 'synthetic-webhook').update(raw).digest('base64'),
  }) });
  assert.equal((await POST(request())).status, 200);
  assert.equal((await POST(request())).status, 200);
  assert.equal(invalidations, 2);
  assert.equal(emails, 0);
  const unsigned = request();
  unsigned.headers.delete('x-wc-webhook-signature');
  assert.equal((await POST(unsigned)).status, 401);
  assert.equal(invalidations, 2);
});

test('catalog links suppress viewport prefetch and show accessible pending feedback', () => {
  const { CatalogLink } = load('src/components/catalog/CatalogLink.tsx', {
    require: id => id === 'react/jsx-runtime'
      ? { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) }
      : { __esModule: true, default: 'Link', useLinkStatus: () => ({ pending: true }) },
  });
  const link = CatalogLink({ href: '/producto/qa', children: 'QA', prefetch: true });
  assert.equal(link.props.prefetch, false);
  assert.equal(link.props.href, '/producto/qa');
  const hint = link.props.children[1].type();
  assert.equal(hint.props.role, 'status');
  assert.equal(hint.props['aria-hidden'], false);
  assert.equal(hint.props.children.props.children, 'Cargando…');
});

test('not-found renders synchronously without data imports or network access', () => {
  const { default: NotFound } = load('src/app/not-found.tsx', {
    require: id => {
      if (id === 'react/jsx-runtime') return {
        jsx: (type, props) => ({ type, props }),
        jsxs: (type, props) => ({ type, props }),
      };
      if (id === 'next/link') return { __esModule: true, default: 'Link' };
      if (id === 'lucide-react') return { Search: 'Search' };
      assert.fail(`Unexpected dependency in not-found: ${id}`);
    },
    fetch: () => assert.fail('The not-found boundary must not fetch data'),
  });
  const tree = NotFound();
  assert.equal(tree.then, undefined);
  const nodes = [];
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    nodes.push(node);
    visit(node.props?.children);
  }
  visit(tree);
  const form = nodes.find(node => node.type === 'form');
  assert.equal(form.props.action, '/buscar');
  assert.equal(form.props.method, 'get');
  const input = nodes.find(node => node.type === 'input');
  assert.equal(input.props.name, 'q');
  assert.equal(input.props['aria-label'], 'Buscar productos');
  const links = nodes.filter(node => node.type === 'Link');
  assert.deepEqual(Array.from(links, node => node.props.href), ['/', '/colecciones']);
  assert.ok(links.every(node => node.props.prefetch === false));
  assert.equal(nodes.some(node => node.type === 'img' || node.type === 'ProductCard'), false);
});
