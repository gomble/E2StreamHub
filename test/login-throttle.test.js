'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLoginThrottle } = require('../src/lib/login-throttle');

const MINUTE_MS = 60 * 1000;

function makeThrottle(options = {}) {
  const clock = { nowMs: 1_000_000 };
  const throttle = createLoginThrottle({
    maxFailures: 3, windowMs: 10 * MINUTE_MS, now: () => clock.nowMs, ...options,
  });
  return { throttle, clock };
}

function fail(throttle, key, times) {
  for (let i = 0; i < times; i++) throttle.recordFailure(key);
}

test('a client with no failures is not blocked', () => {
  const { throttle } = makeThrottle();

  assert.equal(throttle.retryAfterSeconds('1.2.3.4'), 0);
});

test('a client below the failure limit is not blocked', () => {
  const { throttle } = makeThrottle();
  fail(throttle, '1.2.3.4', 2);

  assert.equal(throttle.retryAfterSeconds('1.2.3.4'), 0);
});

test('a client at the failure limit is blocked for the rest of the window', () => {
  const { throttle } = makeThrottle();
  fail(throttle, '1.2.3.4', 3);

  assert.equal(throttle.retryAfterSeconds('1.2.3.4'), 600);
});

test('the remaining block time shrinks as time passes', () => {
  const { throttle, clock } = makeThrottle();
  fail(throttle, '1.2.3.4', 3);
  clock.nowMs += 4 * MINUTE_MS;

  assert.equal(throttle.retryAfterSeconds('1.2.3.4'), 360);
});

test('a block ends once the window has passed', () => {
  const { throttle, clock } = makeThrottle();
  fail(throttle, '1.2.3.4', 3);
  clock.nowMs += 10 * MINUTE_MS;

  assert.equal(throttle.retryAfterSeconds('1.2.3.4'), 0);
});

test('failures are counted per client', () => {
  const { throttle } = makeThrottle();
  fail(throttle, '1.2.3.4', 3);

  assert.equal(throttle.retryAfterSeconds('5.6.7.8'), 0);
});

test('reset clears the failures of a client', () => {
  const { throttle } = makeThrottle();
  fail(throttle, '1.2.3.4', 3);
  throttle.reset('1.2.3.4');

  assert.equal(throttle.retryAfterSeconds('1.2.3.4'), 0);
});

test('old failures outside the window do not count towards the limit', () => {
  const { throttle, clock } = makeThrottle();
  fail(throttle, '1.2.3.4', 2);
  clock.nowMs += 11 * MINUTE_MS;
  fail(throttle, '1.2.3.4', 2);

  assert.equal(throttle.retryAfterSeconds('1.2.3.4'), 0);
});

test('rejects a non-positive failure limit', () => {
  assert.throws(() => createLoginThrottle({ maxFailures: 0 }), RangeError);
});

test('rejects a non-positive window', () => {
  assert.throws(() => createLoginThrottle({ windowMs: 0 }), RangeError);
});
