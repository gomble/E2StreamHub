'use strict';

// Regression: the SSH terminal WebSocket (/ws/ssh) accepted any connection
// without checking the login session, handing out a shell on the receiver.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { startServer, login } = require('./helpers/server');

let server;

before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

// Resolves with how the handshake ended: { opened: true } or { opened: false, status }.
function attemptHandshake(headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws/ssh`, { headers });
    ws.once('open', () => { ws.terminate(); resolve({ opened: true }); });
    ws.once('unexpected-response', (_req, res) => {
      res.resume();
      resolve({ opened: false, status: res.statusCode });
    });
    ws.once('error', err => {
      if (ws.readyState === WebSocket.CONNECTING) reject(err);
    });
  });
}

test('ssh websocket rejects a connection without a login session', async () => {
  const result = await attemptHandshake();

  assert.deepEqual(result, { opened: false, status: 401 });
});

test('ssh websocket rejects a forged session cookie', async () => {
  const result = await attemptHandshake({ Cookie: 'connect.sid=s%3Aforged.signature' });

  assert.deepEqual(result, { opened: false, status: 401 });
});

test('ssh websocket accepts a logged-in session', async () => {
  const cookie = await login(server.baseUrl);

  const result = await attemptHandshake({ Cookie: cookie });

  assert.deepEqual(result, { opened: true });
});

test('ssh websocket rejects a logged-in session from another origin', async () => {
  const cookie = await login(server.baseUrl);

  const result = await attemptHandshake({ Cookie: cookie, Origin: 'http://evil.example' });

  assert.deepEqual(result, { opened: false, status: 403 });
});

test('ssh websocket accepts a logged-in session from the app origin', async () => {
  const cookie = await login(server.baseUrl);

  const result = await attemptHandshake({
    Cookie: cookie,
    Origin: `http://127.0.0.1:${server.port}`,
  });

  assert.deepEqual(result, { opened: true });
});
