'use strict';

// Regression: IPTV entries of service type 4097 were not recognised, so the
// app asked the receiver for their stream and got nothing; and a URL with a
// port lost its port and path. References below are from a real receiver.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { extractIptvUrl, mpegTsInputArgs } = require('../src/lib/iptv');

// Regression: "-scan_all_pmts" made ffmpeg refuse HLS playlists outright.
test('IPTV sources get no MPEG-TS-only input options', () => {
  assert.deepEqual(mpegTsInputArgs(true), []);
});

test('receiver sources keep scanning all programme tables', () => {
  assert.deepEqual(mpegTsInputArgs(false), ['-scan_all_pmts', '1']);
});

test('extracts the URL of a type 4097 entry', () => {
  const sRef = '4097:0:1:0:22DE:1278:0:0:0:0:https%3a//jmp2.uk/plu-5d2c571faeb3e2738ae27933.m3u8:5 Cops';

  assert.equal(extractIptvUrl(sRef), 'https://jmp2.uk/plu-5d2c571faeb3e2738ae27933.m3u8');
});

test('keeps the port and path of a URL with a port', () => {
  const sRef = '4097:0:1:0:22E0:1278:0:0:0:0:http%3a//103.213.31.109%3a90/AajtakHD/playlist.m3u8:Aaj Tak (1080p)';

  assert.equal(extractIptvUrl(sRef), 'http://103.213.31.109:90/AajtakHD/playlist.m3u8');
});

test('keeps encoded colons inside the path', () => {
  const sRef = '4097:0:1:0:22E6:1278:0:0:0:0:https%3a//mn-nl.mncdn.com/alhiwar_live/smil%3aalhiwar.smil/playlist.m3u8:Al Hiwar TV';

  assert.equal(extractIptvUrl(sRef), 'https://mn-nl.mncdn.com/alhiwar_live/smil:alhiwar.smil/playlist.m3u8');
});

test('extracts the URL of type 5001 and 5002 entries', () => {
  assert.equal(extractIptvUrl('5001:0:1:0:1:2:0:0:0:0:http%3a//host/a.ts:Name'), 'http://host/a.ts');
  assert.equal(extractIptvUrl('5002:0:1:0:1:2:0:0:0:0:http%3a//host/b.ts:Name'), 'http://host/b.ts');
});

test('extracts the URL when the entry has no name', () => {
  assert.equal(extractIptvUrl('4097:0:1:0:0:0:0:0:0:0:http%3a//host%3a8080/a.m3u8'), 'http://host:8080/a.m3u8');
});

test('ignores a name containing slashes and colons', () => {
  const sRef = '4097:0:1:0:1:2:0:0:0:0:http%3a//host/a.m3u8:News 24/7: Live';

  assert.equal(extractIptvUrl(sRef), 'http://host/a.m3u8');
});

test('handles an upper-case percent-encoded scheme separator', () => {
  assert.equal(extractIptvUrl('4097:0:1:0:1:2:0:0:0:0:HTTP%3A//host/a.ts:N'), 'HTTP://host/a.ts');
});

test('handles a reference whose URL was already decoded', () => {
  assert.equal(extractIptvUrl('4097:0:1:0:1:2:0:0:0:0:https://host/a.m3u8:Name'), 'https://host/a.m3u8');
});

test('keeps the port of an already decoded URL', () => {
  assert.equal(
    extractIptvUrl('4097:0:1:0:1:2:0:0:0:0:http://host:90/a/playlist.m3u8:Name'),
    'http://host:90/a/playlist.m3u8',
  );
});

test('keeps the port of an already decoded URL without a name', () => {
  assert.equal(extractIptvUrl('4097:0:1:0:1:2:0:0:0:0:http://host:90/a.m3u8'), 'http://host:90/a.m3u8');
});

test('returns null for a satellite channel', () => {
  assert.equal(extractIptvUrl('1:0:19:83:6:85:C00000:0:0:0:'), null);
});

test('returns null for a marker with a label', () => {
  assert.equal(extractIptvUrl('1:64:0:0:0:0:0:0:0:0::FreeSat UK - Entertainment'), null);
});

test('returns null for a recording path', () => {
  assert.equal(extractIptvUrl('1:0:0:0:0:0:0:0:0:0:/media/hdd/movie/film.ts'), null);
});

test('returns null for a non-http scheme', () => {
  assert.equal(extractIptvUrl('4097:0:1:0:1:2:0:0:0:0:rtmp%3a//host/live:Name'), null);
});

test('returns null for a file URL', () => {
  assert.equal(extractIptvUrl('4097:0:1:0:1:2:0:0:0:0:file%3a///etc/passwd:Name'), null);
});

test('returns null for malformed percent-encoding', () => {
  assert.equal(extractIptvUrl('4097:0:1:0:1:2:0:0:0:0:http%3a//host/%E0%A4%A:Name'), null);
});

test('returns null for an empty or missing reference', () => {
  assert.equal(extractIptvUrl(''), null);
  assert.equal(extractIptvUrl(undefined), null);
});
