/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const constants = { SITE_NAME: 'Synthetic QA', SITE_URL: 'https://example.invalid', WHATSAPP_URL: 'https://example.invalid/contact',
  SOCIAL_LINKS: { instagram: 'https://example.invalid/ig', facebook: 'https://example.invalid/fb', tiktok: 'https://example.invalid/tt' } };
const load = () => harness({}, { '@/lib/constants': constants, '@/lib/formatters': { formatPrice: (n) => `$ ${n}` } })('src/lib/email-templates.ts');
const base = { orderNumber: 1, firstName: 'QA', items: [], subtotal: 100, total: 100, city: 'QA', address: 'QA' };

test('retail order receipt never claims an unpaid order was paid', () => {
  const email = load().orderConfirmationHtml({ ...base, paymentMethod: 'wompi' });
  assert.match(email, /pendiente de pago/);
  assert.doesNotMatch(email, /pago fue procesado exitosamente|Pronto prepararemos tu envío/);
});

test('customer-controlled fields cannot inject HTML or links into emails', () => {
  const evil = '<a href="https://phish.example">Paga aquí</a>';
  const t = load();
  const emails = [
    t.orderConfirmationHtml({ ...base, firstName: evil, address: evil, city: evil, couponCode: evil, discount: 5,
      items: [{ name: evil, variant: evil, quantity: 1, price: 10, image: 'javascript:alert(1)' }] }),
    t.welcomeEmailHtml({ firstName: evil }),
    t.orderShippedEmailHtml({ orderNumber: 1, firstName: evil, total: evil, city: evil, address: evil, items: [] }),
    t.orderCancelledEmailHtml({ orderNumber: 1, firstName: evil, total: evil }),
    t.orderRefundedEmailHtml({ orderNumber: 1, firstName: evil, total: evil }),
  ];
  for (const html of emails) {
    assert.doesNotMatch(html, /phish\.example">/);
    assert.doesNotMatch(html, /javascript:/);
  }
});

test('WooCommerce photos become light CDN thumbnails; other hosts are left alone', () => {
  const { emailThumb } = load();
  assert.equal(emailThumb('https://api.rosapastell.com/wp-content/uploads/2026/12/a.jpeg'),
    'https://i0.wp.com/api.rosapastell.com/wp-content/uploads/2026/12/a.jpeg?resize=128,160&ssl=1');
  assert.equal(emailThumb('https://i0.wp.com/api.rosapastell.com/wp-content/uploads/2026/12/a.jpeg?fit=1200%2C1600&ssl=1'),
    'https://i0.wp.com/api.rosapastell.com/wp-content/uploads/2026/12/a.jpeg?resize=128,160&ssl=1');
  assert.equal(emailThumb('https://cdn.example/x.jpg'), 'https://cdn.example/x.jpg');
  assert.equal(emailThumb(''), '');
});

test('order line items from the WooCommerce webhook show variant, quantity and unit price', () => {
  const items = load().emailItemsFromWooLineItems([
    { name: 'Pijama Dakota', quantity: 2, total: '90000', image: { src: 'https://api.rosapastell.com/wp-content/uploads/a.jpg' },
      meta_data: [{ key: 'pa_talla', display_key: 'Talla', display_value: '<p>M</p>' }, { key: '_reduced_stock', display_key: '_reduced_stock', display_value: '2' }] },
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(items)), [{ name: 'Pijama Dakota', variant: 'Talla: M', quantity: 2, price: 45000, image: 'https://api.rosapastell.com/wp-content/uploads/a.jpg' }]);
  const html = load().orderShippedEmailHtml({ orderNumber: 7, firstName: 'Ana', total: '$ 90000', city: 'Ibagué', address: 'Calle 1', items });
  assert.match(html, /Pijama Dakota/);
  assert.match(html, /Talla: M · Cantidad: 2/);
});

test('plain-text version keeps the message and the links', () => {
  const { htmlToText } = harness({}, {})('src/lib/email.ts');
  const html = load().passwordResetEmailHtml({ firstName: 'Ana', resetUrl: 'https://example.invalid/reset?token=abc' });
  const text = htmlToText(html);
  assert.match(text, /Hola, Ana/);
  assert.match(text, /Crear nueva contraseña \(https:\/\/example\.invalid\/reset\?token=abc\)/);
  assert.doesNotMatch(text, /<|&amp;|DM\+Serif/);
});
