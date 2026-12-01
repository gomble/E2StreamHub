'use strict';

// Regression: the login endpoint allowed unlimited password guesses.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, TEST_USERNAME, TEST_PASSWORD } = require('./helpers/server');

const MAX_FAILURES = 10;

let server;

before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

function postLogin(password) {
  return fetch(`${server.baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: TEST_USERNAME, password }),
  });
}

// The tests share one server and one client address, so they run in this
// order on purpose: success first, then exhaust the failure budget.
test('login succeeds with the configured password', async () => {
  const res = await postLogin(TEST_PASSWORD);

  assert.equal(res.status, 200);
});

test('login rejects a wrong password with 401', async () => {
  const res = await postLogin('wrong-password');

  assert.equal(res.status, 401);
});

test('login is blocked with 429 after too many failures, even with the right password', async () => {
  // One failure was already recorded by the previous test.
  for (let i = 1; i < MAX_FAILURES; i++) await postLogin('wrong-password');

  const res = await postLogin(TEST_PASSWORD);

  assert.equal(res.status, 429);
  assert.ok(Number(res.headers.get('retry-after')) > 0);
});
