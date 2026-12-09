/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const { productMetaDescription, clampDescription, META_DESCRIPTION_MAX } = harness()('src/lib/seo.ts');
const price = '$ 45.000';

test('product descriptions are unique by name even when the summary is shared', () => {
  const a = productMetaDescription('Pijama Dakota Top Rib Bordada Lila', 'Pijama Toda En Rib', price);
  const b = productMetaDescription('Pijama Dakota Top Rib Bordada Azul', 'Pijama Toda En Rib', price);
  assert.notEqual(a, b);
  assert.match(a, /^Pijama Dakota Top Rib Bordada Lila — Pijama Toda En Rib\. \$ 45\.000 COP\. Envíos a toda Colombia\.$/);
});

test('long summaries are trimmed but name, price and shipping are kept within 160', () => {
  const d = productMetaDescription('Pijama Victoria Pareja Hombre Cuadros Azul Con Rojo', 'Tela suave y fresca '.repeat(20), price);
  assert.ok(d.length <= META_DESCRIPTION_MAX, d.length);
  assert.ok(d.startsWith('Pijama Victoria Pareja Hombre Cuadros Azul Con Rojo — '));
  assert.ok(d.endsWith(`${price} COP. Envíos a toda Colombia.`));
  assert.match(d, /… \$/);
});

test('missing summary falls back to a descriptive sentence', () => {
  assert.equal(productMetaDescription('Scrunchie Satén', '', price), `Compra Scrunchie Satén en Rosa Pastell, pijamas para mujer. ${price} COP. Envíos a toda Colombia.`);
});

test('clampDescription leaves short text alone and cuts long text at a word', () => {
  assert.equal(clampDescription('  corto   y   claro '), 'corto y claro');
  const long = clampDescription('palabra '.repeat(40));
  assert.ok(long.length <= META_DESCRIPTION_MAX && long.endsWith('…') && !long.includes('palabr…'));
});
