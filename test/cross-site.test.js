'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isCrossSiteRequest } = require('../src/lib/cross-site');

test('allows a same-origin fetch', () => {
  assert.equal(isCrossSiteRequest({ 'sec-fetch-site': 'same-origin', host: 'nas:2000' }), false);
});

test('allows a request typed into the address bar', () => {
  assert.equal(isCrossSiteRequest({ 'sec-fetch-site': 'none', host: 'nas:2000' }), false);
});

test('refuses a cross-site request', () => {
  assert.equal(isCrossSiteRequest({ 'sec-fetch-site': 'cross-site', host: 'nas:2000' }), true);
});

test('refuses a same-site request from another app on the same host', () => {
  assert.equal(isCrossSiteRequest({ 'sec-fetch-site': 'same-site', host: 'nas:2000' }), true);
});

test('Sec-Fetch-Site wins over a matching Origin header', () => {
  const headers = { 'sec-fetch-site': 'cross-site', origin: 'http://nas:2000', host: 'nas:2000' };

  assert.equal(isCrossSiteRequest(headers), true);
});

test('without Sec-Fetch-Site, allows an Origin matching the host', () => {
  assert.equal(isCrossSiteRequest({ origin: 'http://nas:2000', host: 'nas:2000' }), false);
});

test('without Sec-Fetch-Site, allows an Origin matching the forwarded host', () => {
  const headers = { origin: 'https://tv.example', host: '127.0.0.1:2000', 'x-forwarded-host': 'tv.example' };

  assert.equal(isCrossSiteRequest(headers), false);
});

test('without Sec-Fetch-Site, refuses an Origin from another host', () => {
  assert.equal(isCrossSiteRequest({ origin: 'http://evil.example', host: 'nas:2000' }), true);
});

test('without Sec-Fetch-Site, refuses an Origin from another port', () => {
  assert.equal(isCrossSiteRequest({ origin: 'http://nas:8080', host: 'nas:2000' }), true);
});

test('refuses an opaque "null" Origin', () => {
  assert.equal(isCrossSiteRequest({ origin: 'null', host: 'nas:2000' }), true);
});

test('allows a request with neither header (non-browser client)', () => {
  assert.equal(isCrossSiteRequest({ host: 'nas:2000' }), false);
});
