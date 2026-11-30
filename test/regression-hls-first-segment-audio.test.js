'use strict';

// Regression: the first HLS segment listed an audio track but usually held no
// audio packet. ffmpeg read the HLS input with "-fflags +nobuffer", which
// discards the packets read during input analysis; audio then started about
// 1.9 s after video, just past the end of the 2 s first segment. Players that
// insist on every announced track being present failed on segment 0.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

function hlsInputFlags() {
  const server = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  const start = server.indexOf('function buildHlsArgs(');
  assert.notEqual(start, -1, 'buildHlsArgs not found in src/server.js');
  const end = server.indexOf("'-i', sourceUrl", start);
  assert.notEqual(end, -1, 'input option of buildHlsArgs not found');
  const match = server.slice(start, end).match(/'-fflags',\s*'([^']*)'/);
  assert.ok(match, 'buildHlsArgs sets no -fflags');
  return match[1].split('+').filter(Boolean);
}

test('the HLS input keeps the packets read during analysis', () => {
  assert.ok(!hlsInputFlags().includes('nobuffer'));
});

test('the HLS input still generates missing timestamps', () => {
  assert.ok(hlsInputFlags().includes('genpts'));
});

test('the HLS input still drops corrupt packets', () => {
  assert.ok(hlsInputFlags().includes('discardcorrupt'));
});
