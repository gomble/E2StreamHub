'use strict';

// Regression: stream source URLs containing the receiver login were written to
// the server log and mirrored to every browser with the log panel open.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { redactUrlCredentials, redactLogArg } = require('../src/lib/redact');

test('masks user and password in an http URL', () => {
  const line = 'Recording source URL: http://root:hunter2@192.168.1.130:80/file?file=%2Fa.ts';

  assert.equal(
    redactUrlCredentials(line),
    'Recording source URL: http://***:***@192.168.1.130:80/file?file=%2Fa.ts',
  );
});

test('masks percent-encoded credentials', () => {
  const line = 'ffmpeg fallback: http://my%40user:p%3Ass%2Fword@box:8001/1:0:19:83:6:85:C00000:0:0:0:';

  assert.equal(
    redactUrlCredentials(line),
    'ffmpeg fallback: http://***:***@box:8001/1:0:19:83:6:85:C00000:0:0:0:',
  );
});

test('masks an empty password', () => {
  assert.equal(redactUrlCredentials('http://root:@box/x'), 'http://***:***@box/x');
});

test('masks every URL in a multi-line ffmpeg message', () => {
  const message = '[http @ 0x1] http://a:b@box:8001/x: Connection refused\nhttps://c:d@box/y failed';

  assert.equal(
    redactUrlCredentials(message),
    '[http @ 0x1] http://***:***@box:8001/x: Connection refused\nhttps://***:***@box/y failed',
  );
});

test('leaves a URL without credentials unchanged', () => {
  const line = 'stream.m3u resolved: http://192.168.1.130:17999/stream.ts';

  assert.equal(redactUrlCredentials(line), line);
});

test('leaves a service reference with colons unchanged', () => {
  const line = 'fMP4 stream: 1:0:19:83:6:85:C00000:0:0:0:  recording=false  program=131';

  assert.equal(redactUrlCredentials(line), line);
});

test('leaves an IPTV service reference with an embedded URL unchanged', () => {
  const line = 'hls start: 5002:0:1:0:0:0:0:0:0:0:http%3a//host/path:Name program=null';

  assert.equal(redactUrlCredentials(line), line);
});

test('leaves an e-mail address unchanged', () => {
  assert.equal(redactUrlCredentials('contact: someone@example.com'), 'contact: someone@example.com');
});

test('returns an empty string unchanged', () => {
  assert.equal(redactUrlCredentials(''), '');
});

test('redactLogArg redacts string arguments', () => {
  assert.equal(redactLogArg('http://u:p@h/'), 'http://***:***@h/');
});

test('redactLogArg passes non-string arguments through untouched', () => {
  const payload = { url: 'http://u:p@h/' };

  assert.equal(redactLogArg(payload), payload);
});
