'use strict';

// Regression: any website could call the API with a logged-in user's session
// cookie — e.g. an <img> pointing at /api/powerstate switched the receiver off.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { startServer, login } = require('./helpers/server');

let server;
let cookie;

before(async () => {
  server = await startServer();
  cookie = await login(server.baseUrl);
});
after(async () => { await server.stop(); });

// node:http instead of fetch: fetch refuses to send Sec-Fetch-* headers.
function request(method, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: server.port, method, path, headers: { Cookie: cookie, ...headers } },
      res => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

test('a same-origin API call with a session is served', async () => {
  const res = await request('GET', '/api/appsettings', { 'Sec-Fetch-Site': 'same-origin' });

  assert.equal(res.status, 200);
});

test('an API call from a non-browser client with a session is served', async () => {
  const res = await request('GET', '/api/appsettings');

  assert.equal(res.status, 200);
});

test('a cross-site GET to the API is refused despite a valid session', async () => {
  const res = await request('GET', '/api/appsettings', { 'Sec-Fetch-Site': 'cross-site' });

  assert.equal(res.status, 403);
});

test('a cross-site POST identified only by its Origin is refused', async () => {
  const res = await request('POST', '/auth/logout', { Origin: 'http://evil.example' });

  assert.equal(res.status, 403);
});

test('a cross-site link to the app page itself still works', async () => {
  const res = await request('GET', '/', { 'Sec-Fetch-Site': 'cross-site' });

  assert.equal(res.status, 200);
});

test('the session cookie is marked SameSite=Lax', async () => {
  const res = await fetch(`${server.baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'tester', password: 'correct-horse-battery' }),
  });

  assert.match(res.headers.getSetCookie()[0], /SameSite=Lax/i);
});
