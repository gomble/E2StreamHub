'use strict';

/**
 * Tracks failed logins per client and blocks further attempts once a client
 * has failed too often within a time window.
 *
 * @param {object} [options]
 * @param {number} [options.maxFailures=10] Failures allowed per window.
 * @param {number} [options.windowMs=900000] Window length (default 15 min).
 * @param {() => number} [options.now=Date.now] Clock, injectable for tests.
 * @returns {{
 *   retryAfterSeconds: (key: string) => number,
 *   recordFailure: (key: string) => void,
 *   reset: (key: string) => void,
 * }}
 */
function createLoginThrottle({ maxFailures = 10, windowMs = 15 * 60 * 1000, now = Date.now } = {}) {
  if (!Number.isInteger(maxFailures) || maxFailures < 1) {
    throw new RangeError('maxFailures must be a positive integer');
  }
  if (!(windowMs > 0)) throw new RangeError('windowMs must be positive');

  const failuresByKey = new Map(); // key → timestamps of failures inside the window

  function recentFailures(key) {
    const cutoff = now() - windowMs;
    const recent = (failuresByKey.get(key) || []).filter(timestamp => timestamp > cutoff);
    if (recent.length > 0) failuresByKey.set(key, recent);
    else failuresByKey.delete(key);
    return recent;
  }

  // Without this an attacker rotating source addresses grows the map forever.
  function dropExpiredKeys() {
    for (const key of [...failuresByKey.keys()]) recentFailures(key);
  }

  return {
    /** Seconds until the client may try again; 0 when it is not blocked. */
    retryAfterSeconds(key) {
      const recent = recentFailures(key);
      if (recent.length < maxFailures) return 0;
      const oldestCounted = recent[recent.length - maxFailures];
      return Math.max(1, Math.ceil((oldestCounted + windowMs - now()) / 1000));
    },
    recordFailure(key) {
      dropExpiredKeys();
      failuresByKey.set(key, [...recentFailures(key), now()]);
    },
    reset(key) {
      failuresByKey.delete(key);
    },
  };
}

module.exports = { createLoginThrottle };
