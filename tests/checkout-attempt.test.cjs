const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const mod = harness({ crypto: globalThis.crypto, TextEncoder })('src/lib/checkout-attempt.ts');
function store() {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}
let n = 0;
const newKey = () => `key-${++n}-0000000000000000`;
const payload = JSON.stringify({ billing: { email: 'qa@example.invalid', phone: '3000000000', address_1: 'Calle 1' }, line_items: [{ product_id: 1, quantity: 40 }] });

test('a reload with the same order reuses the key, so a lost response cannot duplicate it', async () => {
  const s = store();
  const first = await mod.attemptKeyFor(payload, s, 1_000, newKey);
  const afterReload = await mod.attemptKeyFor(payload, s, 60_000, newKey);
  assert.equal(afterReload, first);
});

test('a different order, or an expired attempt, gets a new key', async () => {
  const s = store();
  const first = await mod.attemptKeyFor(payload, s, 1_000, newKey);
  assert.notEqual(await mod.attemptKeyFor(payload.replace('40', '39'), s, 2_000, newKey), first);
  const t = store();
  const old = await mod.attemptKeyFor(payload, t, 0, newKey);
  assert.notEqual(await mod.attemptKeyFor(payload, t, mod.ATTEMPT_TTL_MS + 1, newKey), old);
});

test('personal data is never written to the browser storage', async () => {
  const s = store();
  await mod.attemptKeyFor(payload, s, 1_000, newKey);
  const saved = [...s.m.values()].join('');
  for (const secret of ['qa@example.invalid', '3000000000', 'Calle 1', 'line_items']) assert.ok(!saved.includes(secret));
  assert.match(JSON.parse(saved).digest, /^[0-9a-f]{64}$/);
});

test('409 keeps the key (the order may exist); only success or a stock rejection forgets it', () => {
  assert.equal(mod.attemptOutcome(201, {}), 'forget');
  assert.equal(mod.attemptOutcome(400, { stockError: true }), 'forget');
  assert.equal(mod.attemptOutcome(409, { error: 'Este intento ya fue utilizado.' }), 'conflict');
  assert.equal(mod.attemptOutcome(503, {}), 'keep');
  assert.equal(mod.attemptOutcome(500, null), 'keep');
  assert.equal(mod.attemptOutcome(400, { validationError: true }), 'keep');
});

test('forgetting starts a fresh attempt', async () => {
  const s = store();
  const first = await mod.attemptKeyFor(payload, s, 1_000, newKey);
  mod.forgetAttempt(s);
  assert.notEqual(await mod.attemptKeyFor(payload, s, 2_000, newKey), first);
});
