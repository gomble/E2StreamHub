'use strict';

const crypto = require('node:crypto');

const HASH_PREFIX = 'scrypt';
const SALT_BYTES = 16;
const KEY_BYTES = 32;

/**
 * Compares two strings without leaking, through timing, how many leading
 * characters match. Hashing first makes both inputs the same length, which
 * timingSafeEqual requires.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function safeEqual(a, b) {
  const digestA = crypto.createHash('sha256').update(String(a)).digest();
  const digestB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

/**
 * @param {unknown} stored
 * @returns {boolean} true when the value was produced by hashPassword().
 */
function isHashedPassword(stored) {
  return typeof stored === 'string' && stored.split('$').length === 3
    && stored.startsWith(`${HASH_PREFIX}$`);
}

/**
 * Hashes a password for storage in config.json.
 *
 * @param {string} password Non-empty plain-text password.
 * @returns {string} "scrypt$<salt base64>$<key base64>"
 * @throws {TypeError} when the password is not a non-empty string.
 */
function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new TypeError('Password must be a non-empty string');
  }
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = crypto.scryptSync(password, salt, KEY_BYTES);
  return [HASH_PREFIX, salt.toString('base64'), key.toString('base64')].join('$');
}

/**
 * Checks a login attempt against the stored password.
 *
 * The stored value is either a hashPassword() result or plain text — plain
 * text is what the APP_PASSWORD environment variable and configs written by
 * older versions contain.
 *
 * @param {unknown} candidate Password supplied by the user.
 * @param {string} stored Stored password or hash.
 * @returns {boolean}
 */
function verifyPassword(candidate, stored) {
  if (typeof candidate !== 'string' || typeof stored !== 'string' || stored.length === 0) {
    return false;
  }
  if (!isHashedPassword(stored)) return safeEqual(candidate, stored);

  const [, saltB64, keyB64] = stored.split('$');
  const expected = Buffer.from(keyB64, 'base64');
  if (expected.length !== KEY_BYTES) return false;
  const actual = crypto.scryptSync(candidate, Buffer.from(saltB64, 'base64'), KEY_BYTES);
  return crypto.timingSafeEqual(actual, expected);
}

module.exports = { safeEqual, isHashedPassword, hashPassword, verifyPassword };
