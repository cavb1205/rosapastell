/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node tests. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness } = require('./ts-harness.cjs');

const load = fetch => harness({ fetch }, { 'next/headers': { cookies: async () => ({}) } })('src/lib/auth.ts');

test('nginx 429 becomes a throttling error, not "wrong credentials"', async () => {
  const { wpLogin, LoginThrottledError } = load(async () => ({ ok: false, status: 429, json: async () => { throw new Error('html body'); } }));
  await assert.rejects(wpLogin('a@b.co', 'x'), err => err instanceof LoginThrottledError && /Espera un minuto/.test(err.message));
});

test('unknown email and wrong password give the same Spanish message, without HTML', async () => {
  for (const code of ['[jwt_auth] invalid_email', '[jwt_auth] invalid_username', '[jwt_auth] incorrect_password']) {
    const { wpLogin, LoginThrottledError, LOGIN_FAILED_MESSAGE } = load(async () => ({ ok: false, status: 403,
      json: async () => ({ code, message: '<strong>Error:</strong> Unknown email address. Check again or try your username.' }) }));
    await assert.rejects(wpLogin('a@b.co', 'x'), err => !(err instanceof LoginThrottledError) && err.message === LOGIN_FAILED_MESSAGE);
    assert.doesNotMatch(LOGIN_FAILED_MESSAGE, /<|Unknown|Error:/);
  }
});

test('server errors on login are not reported as wrong credentials', async () => {
  const { wpLogin, LOGIN_UNAVAILABLE_MESSAGE } = load(async () => ({ ok: false, status: 502, json: async () => { throw new Error('html'); } }));
  await assert.rejects(wpLogin('a@b.co', 'x'), err => err.message === LOGIN_UNAVAILABLE_MESSAGE);
});

test('registration never shows WooCommerce English/HTML messages', async () => {
  const reg = { email: 'a@b.co', password: 'Secreta123!', firstName: 'A', lastName: 'B' };
  const dup = load(async () => ({ ok: false, status: 400, json: async () => ({ code: 'registration-error-email-exists', message: 'An account is already registered with your email address. <a href="#">Please log in.</a>' }) }));
  await assert.rejects(dup.wpRegister(reg), err => err.message === 'EMAIL_ALREADY_REGISTERED');
  const other = load(async () => ({ ok: false, status: 400, json: async () => ({ code: 'rest_invalid_param', message: '<strong>Error:</strong> Invalid parameter(s): billing' }) }));
  await assert.rejects(other.wpRegister(reg), err => err.message === other.REGISTER_FAILED_MESSAGE && !/Invalid|</.test(err.message));
});
