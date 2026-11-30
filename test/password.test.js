'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  safeEqual, isHashedPassword, hashPassword, verifyPassword,
} = require('../src/lib/password');

test('safeEqual returns true for identical strings', () => {
  assert.equal(safeEqual('admin', 'admin'), true);
});

test('safeEqual returns false for strings of different length', () => {
  assert.equal(safeEqual('admin', 'administrator'), false);
});

test('safeEqual returns false for same-length different strings', () => {
  assert.equal(safeEqual('admin', 'admim'), false);
});

test('hashPassword does not contain the plain password', () => {
  assert.equal(hashPassword('correct-horse').includes('correct-horse'), false);
});

test('hashPassword produces a value recognised as hashed', () => {
  assert.equal(isHashedPassword(hashPassword('correct-horse')), true);
});

test('hashPassword salts: the same password hashes differently each time', () => {
  assert.notEqual(hashPassword('correct-horse'), hashPassword('correct-horse'));
});

test('hashPassword rejects an empty password', () => {
  assert.throws(() => hashPassword(''), TypeError);
});

test('hashPassword rejects a non-string password', () => {
  assert.throws(() => hashPassword(undefined), TypeError);
});

test('isHashedPassword returns false for plain text', () => {
  assert.equal(isHashedPassword('admin'), false);
});

test('verifyPassword accepts the right password against a hash', () => {
  assert.equal(verifyPassword('correct-horse', hashPassword('correct-horse')), true);
});

test('verifyPassword rejects a wrong password against a hash', () => {
  assert.equal(verifyPassword('wrong-horse', hashPassword('correct-horse')), false);
});

test('verifyPassword handles unicode passwords', () => {
  assert.equal(verifyPassword('pässwörd-🔑', hashPassword('pässwörd-🔑')), true);
});

test('verifyPassword accepts the right password against legacy plain text', () => {
  assert.equal(verifyPassword('admin', 'admin'), true);
});

test('verifyPassword rejects a wrong password against legacy plain text', () => {
  assert.equal(verifyPassword('nimda', 'admin'), false);
});

test('verifyPassword rejects the hash itself used as the password', () => {
  const stored = hashPassword('correct-horse');

  assert.equal(verifyPassword(stored, stored), false);
});

test('verifyPassword rejects a missing candidate', () => {
  assert.equal(verifyPassword(undefined, 'admin'), false);
});

test('verifyPassword rejects everything when nothing is stored', () => {
  assert.equal(verifyPassword('', ''), false);
});

test('verifyPassword rejects a hash with a truncated key', () => {
  assert.equal(verifyPassword('correct-horse', 'scrypt$c2FsdA==$c2hvcnQ='), false);
});
