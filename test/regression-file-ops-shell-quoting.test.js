'use strict';

// Regression: the file browser built receiver shell commands by pasting paths
// between double quotes (rm -rf "<path>"), so a file name containing ", $ or
// a backtick ran as shell code or hit the wrong file.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { shellQuote, shellCommand, attachmentDisposition } = require('../src/lib/shell');

test('shellQuote wraps a plain path in single quotes', () => {
  assert.equal(shellQuote('/media/hdd/movie.ts'), `'/media/hdd/movie.ts'`);
});

test('shellQuote keeps spaces inside one argument', () => {
  assert.equal(shellQuote('/media/hdd/my movie.ts'), `'/media/hdd/my movie.ts'`);
});

test('shellQuote neutralises command substitution', () => {
  assert.equal(shellQuote('/tmp/$(reboot)'), `'/tmp/$(reboot)'`);
});

test('shellQuote neutralises backticks and double quotes', () => {
  assert.equal(shellQuote('/tmp/a"; `reboot` #'), `'/tmp/a"; \`reboot\` #'`);
});

test('shellQuote escapes single quotes', () => {
  assert.equal(shellQuote(`/tmp/it's`), `'/tmp/it'\\''s'`);
});

test('shellQuote keeps unicode names intact', () => {
  assert.equal(shellQuote('/media/hdd/Füße 🎬.ts'), `'/media/hdd/Füße 🎬.ts'`);
});

test('shellQuote rejects an empty string', () => {
  assert.throws(() => shellQuote(''), TypeError);
});

test('shellQuote rejects a non-string', () => {
  assert.throws(() => shellQuote(undefined), TypeError);
});

test('shellQuote rejects NUL bytes', () => {
  assert.throws(() => shellQuote('/tmp/a\0b'), TypeError);
});

test('shellCommand separates options from paths with --', () => {
  assert.equal(shellCommand('rm -rf', '-rf'), `rm -rf -- '-rf'`);
});

test('shellCommand quotes every path', () => {
  assert.equal(shellCommand('mv', '/a b', '/c$d'), `mv -- '/a b' '/c$d'`);
});

// The receiver runs a POSIX shell, so check against a real one where available.
test('a real shell reads a quoted hostile name back unchanged', { skip: !hasPosixShell() }, () => {
  const hostile = `a'b"c $(echo pwned) \`echo pwned\` \\ ;&|<>*?~#!`;

  const output = execFileSync('sh', ['-c', `printf %s ${shellQuote(hostile)}`]).toString();

  assert.equal(output, hostile);
});

test('attachmentDisposition keeps a simple name', () => {
  assert.equal(
    attachmentDisposition('lamedb'),
    `attachment; filename="lamedb"; filename*=UTF-8''lamedb`,
  );
});

test('attachmentDisposition cannot be broken out of with quotes', () => {
  assert.equal(
    attachmentDisposition('a"; evil="1'),
    `attachment; filename="a_; evil=_1"; filename*=UTF-8''a%22%3B%20evil%3D%221`,
  );
});

test('attachmentDisposition encodes non-ASCII names', () => {
  assert.equal(
    attachmentDisposition('Füße.ts'),
    `attachment; filename="F__e.ts"; filename*=UTF-8''F%C3%BC%C3%9Fe.ts`,
  );
});

test('attachmentDisposition falls back to a default for an empty name', () => {
  assert.equal(attachmentDisposition(''), `attachment; filename="download"; filename*=UTF-8''`);
});

function hasPosixShell() {
  try {
    execFileSync('sh', ['-c', 'true']);
    return true;
  } catch {
    return false;
  }
}
