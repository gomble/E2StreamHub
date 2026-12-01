'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {
  classifyFirstBytes, probeSource, playerErrorFor, noVideoDeadlineMs,
  RECEIVER_NOT_DELIVERING, RECEIVER_UNREACHABLE,
} = require('../src/lib/receiver-probe');

// ── noVideoDeadlineMs ───────────────────────────────────────────────────────

test('the no-video deadline is the analyze duration plus a grace period', () => {
  assert.equal(noVideoDeadlineMs('2000000'), 7000);
});

test('a long configured analyze duration pushes the deadline out', () => {
  assert.equal(noVideoDeadlineMs('10000000'), 15000);
});

test('the deadline accepts a number as well as the stored text', () => {
  assert.equal(noVideoDeadlineMs(2000000), 7000);
});

test('an unusable analyze duration falls back to the ffmpeg default of 5 s', () => {
  for (const value of ['', 'abc', '0', '-5', undefined]) {
    assert.equal(noVideoDeadlineMs(value), 10000, String(value));
  }
});
const { getFreePort } = require('./helpers/server');

// ── classifyFirstBytes ──────────────────────────────────────────────────────

test('MPEG-TS data is a stream', () => {
  assert.equal(classifyFirstBytes(Buffer.from([0x47, 0x40, 0x00, 0x10])), 'stream');
});

// Copied from a real receiver that had no free tuner for the channel.
test('an HTTP 400 line sent as the body means the receiver refused', () => {
  assert.equal(classifyFirstBytes(Buffer.from('HTTP/1.0 400 Bad Request\r\n\r\n')), 'refused');
});

test('an HTTP 5xx line sent as the body means the receiver refused', () => {
  assert.equal(classifyFirstBytes(Buffer.from('HTTP/1.1 503 Service Unavailable\r\n')), 'refused');
});

test('no bytes at all is silence', () => {
  assert.equal(classifyFirstBytes(null), 'silent');
  assert.equal(classifyFirstBytes(Buffer.alloc(0)), 'silent');
});

test('anything else is unknown, not an error', () => {
  assert.equal(classifyFirstBytes(Buffer.from('#EXTM3U\n')), 'unknown');
});

test('a successful HTTP line as body is not a refusal', () => {
  assert.equal(classifyFirstBytes(Buffer.from('HTTP/1.0 200 OK\r\n')), 'unknown');
});

// ── probeSource, against small local stand-ins for the receiver ────────────

const servers = [];
after(() => { for (const server of servers) server.closeAllConnections(), server.close(); });

function fakeReceiver(onRequest) {
  return new Promise(resolve => {
    const server = http.createServer(onRequest);
    servers.push(server);
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}/1:0:19:1:2:3:4:0:0:0:`));
  });
}

test('probe reports a stream when transport-stream data arrives', async () => {
  const url = await fakeReceiver((req, res) => {
    res.writeHead(200, { 'Content-Type': 'video/mpeg' });
    res.write(Buffer.from([0x47, 0x00, 0x00, 0x10])); // and keeps the connection open, like a live stream
  });

  assert.equal(await probeSource(url), 'stream');
});

test('probe reports a refusal when the body is an HTTP error line', async () => {
  const url = await fakeReceiver((req, res) => {
    res.writeHead(200, { 'Content-Type': 'video/mpeg' });
    res.end('HTTP/1.0 400 Bad Request\r\n\r\n');
  });

  assert.equal(await probeSource(url), 'refused');
});

test('probe reports silence when the connection stays open without data', async () => {
  const url = await fakeReceiver((req, res) => { res.writeHead(200); res.flushHeaders(); });

  assert.equal(await probeSource(url, { timeoutMs: 150 }), 'silent');
});

test('probe reports silence when the connection is closed without data', async () => {
  const url = await fakeReceiver((req, res) => { res.writeHead(200); res.end(); });

  assert.equal(await probeSource(url), 'silent');
});

test('probe reports unreachable when nothing listens', async () => {
  const closedPort = await getFreePort();

  assert.equal(await probeSource(`http://127.0.0.1:${closedPort}/x`), 'unreachable');
});

test('probe reports unreachable for a malformed URL instead of throwing', async () => {
  assert.equal(await probeSource('not a url'), 'unreachable');
});

test('probe closes its connection once it has an answer', async () => {
  let closed;
  const connectionClosed = new Promise(resolve => { closed = resolve; });
  const url = await fakeReceiver((req, res) => {
    req.socket.once('close', closed);
    res.writeHead(200);
    res.write(Buffer.from([0x47]));
  });

  await probeSource(url);

  await connectionClosed; // the test times out if the stream were left open
});

// ── playerErrorFor ──────────────────────────────────────────────────────────

test('a refusal becomes a 503 the player can explain', () => {
  assert.deepEqual(playerErrorFor('refused'), {
    status: 503,
    body: { error: RECEIVER_NOT_DELIVERING, code: 'RECEIVER_NOT_DELIVERING' },
  });
});

test('silence becomes the same 503', () => {
  assert.equal(playerErrorFor('silent').body.code, 'RECEIVER_NOT_DELIVERING');
});

test('an unreachable receiver becomes a 502', () => {
  assert.deepEqual(playerErrorFor('unreachable'), {
    status: 502,
    body: { error: RECEIVER_UNREACHABLE, code: 'RECEIVER_UNREACHABLE' },
  });
});

test('a working or unidentified source is no error: the stream is retried', () => {
  assert.equal(playerErrorFor('stream'), null);
  assert.equal(playerErrorFor('unknown'), null);
});
