/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

function load(routes) {
  const fetch = async (url) => {
    const u = new URL(url);
    const key = `${u.pathname.replace('/wp-json/wc/v3/', '')}?slug=${u.searchParams.get('slug')}`;
    return new Response(JSON.stringify(routes[key] ?? []), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return harness({ fetch })('src/lib/woocommerce.ts');
}

test('sold-out product goes to its category when the category has products', async () => {
  const { getUnavailableProductRedirect } = load({
    'products?slug=pijama-victoria-mono-azul': [{ categories: [{ slug: 'pijama-victoria' }] }],
    'products/categories?slug=pijama-victoria': [{ slug: 'pijama-victoria', count: 131 }],
  });
  assert.equal(await getUnavailableProductRedirect('pijama-victoria-mono-azul'), '/categorias/pijama-victoria');
});

test('sold-out product in an empty category goes to the collections page', async () => {
  const { getUnavailableProductRedirect } = load({
    'products?slug=pijama-hellen-rosa': [{ categories: [{ slug: 'pijama-hellen' }] }],
    'products/categories?slug=pijama-hellen': [{ slug: 'pijama-hellen', count: 0 }],
  });
  assert.equal(await getUnavailableProductRedirect('pijama-hellen-rosa'), '/colecciones');
});

test('a product that does not exist is not redirected', async () => {
  const { getUnavailableProductRedirect } = load({});
  assert.equal(await getUnavailableProductRedirect('no-existe'), null);
});
