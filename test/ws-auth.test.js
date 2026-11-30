'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isAllowedWebSocketOrigin } = require('../src/lib/ws-auth');

test('allows a request without an Origin header (non-browser client)', () => {
  assert.equal(isAllowedWebSocketOrigin({ host: 'nas:2000' }), true);
});

test('allows an Origin matching the Host header', () => {
  assert.equal(isAllowedWebSocketOrigin({ origin: 'http://nas:2000', host: 'nas:2000' }), true);
});

test('allows an https Origin matching the Host header', () => {
  assert.equal(isAllowedWebSocketOrigin({ origin: 'https://tv.example', host: 'tv.example' }), true);
});

test('compares hosts case-insensitively', () => {
  assert.equal(isAllowedWebSocketOrigin({ origin: 'http://NAS:2000', host: 'nas:2000' }), true);
});

test('allows an Origin matching the host forwarded by a reverse proxy', () => {
  const headers = {
    origin: 'https://tv.example',
    host: '127.0.0.1:2000',
    'x-forwarded-host': 'tv.example',
  };
  assert.equal(isAllowedWebSocketOrigin(headers), true);
});

test('rejects an Origin with a different host', () => {
  assert.equal(isAllowedWebSocketOrigin({ origin: 'http://evil.example', host: 'nas:2000' }), false);
});

test('rejects an Origin with a different port', () => {
  assert.equal(isAllowedWebSocketOrigin({ origin: 'http://nas:8080', host: 'nas:2000' }), false);
});

test('rejects an unparseable Origin', () => {
  assert.equal(isAllowedWebSocketOrigin({ origin: 'null', host: 'nas:2000' }), false);
});

test('rejects an Origin when the Host header is missing', () => {
  assert.equal(isAllowedWebSocketOrigin({ origin: 'http://nas:2000' }), false);
});
