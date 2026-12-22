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

function retryHarness(responses) {
  const calls = [], waits = [], retries = [];
  const send = async () => {
    calls.push(1);
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  const opts = { sleep: async (ms) => { waits.push(ms); }, random: () => 0.5, onRetry: (n) => retries.push(n) };
  return { send, opts, calls, waits, retries };
}

test('a busy server (503) is retried until the order is secured', async () => {
  const h = retryHarness([{ status: 503, body: {} }, { status: 503, body: {} }, { status: 201, body: { id: 1 } }]);
  const res = await mod.sendWithRetry(h.send, h.opts);
  assert.equal(res.status, 201);
  assert.equal(h.calls.length, 3);
  assert.deepEqual(h.retries, [1, 2]);
  assert.ok(h.waits.every((ms) => ms >= 3000 && ms <= 6000));
});

test('a dropped connection is retried too', async () => {
  const h = retryHarness([new TypeError('Failed to fetch'), { status: 201, body: { id: 1 } }]);
  assert.equal((await mod.sendWithRetry(h.send, h.opts)).status, 201);
});

test('stock, conflict and rate-limit answers are final, never retried', async () => {
  for (const status of [400, 409, 429]) {
    const h = retryHarness([{ status, body: {} }, { status: 201, body: {} }]);
    assert.equal((await mod.sendWithRetry(h.send, h.opts)).status, status);
    assert.equal(h.calls.length, 1);
  }
});

test('after the last retry the error is returned (the key stays for a manual retry)', async () => {
  const h = retryHarness(Array.from({ length: 6 }, () => ({ status: 503, body: {} })));
  assert.equal((await mod.sendWithRetry(h.send, h.opts)).status, 503);
  assert.equal(h.calls.length, 6);
  const down = retryHarness(Array.from({ length: 6 }, () => new TypeError('Failed to fetch')));
  await assert.rejects(mod.sendWithRetry(down.send, down.opts), TypeError);
});
