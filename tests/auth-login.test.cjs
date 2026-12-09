/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const load = fetch => harness({ fetch }, { 'next/headers': { cookies: async () => ({}) } })('src/lib/auth.ts');

test('nginx 429 becomes a throttling error, not "wrong credentials"', async () => {
  const { wpLogin, LoginThrottledError } = load(async () => ({ ok: false, status: 429, json: async () => { throw new Error('html body'); } }));
  await assert.rejects(wpLogin('a@b.co', 'x'), err => err instanceof LoginThrottledError && /Espera un minuto/.test(err.message));
});

test('a WordPress 403 keeps the credentials message', async () => {
  const { wpLogin, LoginThrottledError } = load(async () => ({ ok: false, status: 403, json: async () => ({ message: 'Unknown username.' }) }));
  await assert.rejects(wpLogin('a@b.co', 'x'), err => !(err instanceof LoginThrottledError) && err.message === 'Unknown username.');
});
