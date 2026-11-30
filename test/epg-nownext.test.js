'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { withoutEmptyEvents } = require('../src/lib/epg');
const { startServer, login } = require('./helpers/server');

// Rows as a real receiver sends them (shortened).
const BBC_ONE = '1:0:19:287B:800:2:11A0000:0:0:0:';
const NOW = {
  id: 16103, begin_timestamp: 1796035500, duration_sec: 1800, title: 'Farm 999',
  sref: BBC_ONE, sname: 'BBC One Lon HD',
};
const NEXT = {
  id: 16104, begin_timestamp: 1796037300, duration_sec: 3600, title: 'Homes Under the Hammer',
  sref: BBC_ONE, sname: 'BBC One Lon HD',
};
const MARKER = {
  id: null, begin_timestamp: 0, duration_sec: 0, title: 'N/A',
  sref: '1:64:0:0:0:0:0:0:0:0::FreeSat UK - Entertainment', sname: 'FreeSat UK - Entertainment',
};

// ── withoutEmptyEvents ──────────────────────────────────────────────────────

test('keeps now and next rows of a channel with guide data', () => {
  assert.deepEqual(withoutEmptyEvents({ result: true, events: [NOW, NEXT] }).events, [NOW, NEXT]);
});

test('drops rows without a programme', () => {
  const answer = withoutEmptyEvents({ result: true, events: [MARKER, NOW, MARKER, NEXT] });

  assert.deepEqual(answer.events, [NOW, NEXT]);
});

test('keeps the other fields of the answer', () => {
  assert.equal(withoutEmptyEvents({ result: true, events: [MARKER] }).result, true);
});

test('returns an empty list when nothing has a programme', () => {
  assert.deepEqual(withoutEmptyEvents({ result: true, events: [MARKER, MARKER] }).events, []);
});

test('tolerates a start time sent as text', () => {
  const answer = withoutEmptyEvents({ events: [{ ...NOW, begin_timestamp: '1796035500' }] });

  assert.equal(answer.events.length, 1);
});

test('tolerates malformed rows', () => {
  assert.deepEqual(withoutEmptyEvents({ events: [null, {}, NOW] }).events, [NOW]);
});

test('passes an error answer of the receiver through unchanged', () => {
  const error = { result: false, message: 'Missing mandatory parameter bRef' };

  assert.equal(withoutEmptyEvents(error), error);
});

test('passes a non-object through unchanged', () => {
  assert.equal(withoutEmptyEvents(null), null);
});

// ── GET /api/epgnownext, against a stand-in for the receiver ────────────────

const BOUQUET = '1:7:1:0:0:0:0:0:0:0:FROM BOUQUET "userbouquet.test.tv" ORDER BY bouquet';
let receiver;
let receiverRequests;
let server;
let cookie;

before(async () => {
  receiverRequests = [];
  receiver = http.createServer((req, res) => {
    receiverRequests.push(new URL(req.url, 'http://receiver'));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ result: true, events: [MARKER, MARKER, NOW, NEXT] }));
  });
  await new Promise(resolve => receiver.listen(0, '127.0.0.1', resolve));
  server = await startServer({ ENIGMA2_PORT: String(receiver.address().port) });
  cookie = await login(server.baseUrl);
});
after(async () => {
  await server.stop();
  receiver.closeAllConnections();
  receiver.close();
});

function nowNext(query, headers = { Cookie: cookie }) {
  return fetch(`${server.baseUrl}/api/epgnownext${query}`, { headers });
}

test('now/next requires a login', async () => {
  const res = await nowNext(`?bRef=${encodeURIComponent(BOUQUET)}`, {});

  assert.equal(res.status, 401);
});

test('now/next without a bouquet is a 400, and the receiver is not asked', async () => {
  const requestsBefore = receiverRequests.length;

  const res = await nowNext('');

  assert.equal(res.status, 400);
  assert.equal(receiverRequests.length, requestsBefore);
});

test('now/next returns the programmes of the bouquet without empty rows', async () => {
  const res = await nowNext(`?bRef=${encodeURIComponent(BOUQUET)}`);

  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { result: true, events: [NOW, NEXT] });
});

test('now/next asks the receiver for exactly the requested bouquet', async () => {
  await nowNext(`?bRef=${encodeURIComponent(BOUQUET)}`);

  const asked = receiverRequests.find(url => url.pathname === '/api/epgnownext');
  assert.equal(asked.searchParams.get('bRef'), BOUQUET);
});

test('now/next answers repeated requests from the cache', async () => {
  const other = BOUQUET.replace('test', 'cached');
  await nowNext(`?bRef=${encodeURIComponent(other)}`);
  const requestsAfterFirst = receiverRequests.length;

  await nowNext(`?bRef=${encodeURIComponent(other)}`);

  assert.equal(receiverRequests.length, requestsAfterFirst);
});

test('now/next reports an unreachable receiver as 502', async () => {
  const offline = await startServer(); // helper default: the receiver port is closed
  try {
    const offlineCookie = await login(offline.baseUrl);
    const res = await fetch(
      `${offline.baseUrl}/api/epgnownext?bRef=${encodeURIComponent(BOUQUET)}`,
      { headers: { Cookie: offlineCookie } },
    );

    assert.equal(res.status, 502);
  } finally {
    await offline.stop();
  }
});
