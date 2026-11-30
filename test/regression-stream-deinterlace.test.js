'use strict';

// Regression: interlaced broadcasts (1080i) were encoded as progressive video
// without deinterlacing, leaving comb artefacts on everything that moves.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DEINTERLACE_FILTER, deinterlaceArgs, isEnabled } = require('../src/lib/video-filters');

test('deinterlaceArgs adds a video filter when enabled', () => {
  assert.deepEqual(deinterlaceArgs(true), ['-vf', DEINTERLACE_FILTER]);
});

test('deinterlaceArgs adds nothing when disabled', () => {
  assert.deepEqual(deinterlaceArgs(false), []);
});

test('the filter leaves progressive frames untouched', () => {
  assert.match(DEINTERLACE_FILTER, /deint=interlaced/);
});

test('the filter keeps the frame rate (one frame out per frame in)', () => {
  assert.match(DEINTERLACE_FILTER, /mode=send_frame/);
});

test('isEnabled is on by default', () => {
  assert.equal(isEnabled(undefined), true);
  assert.equal(isEnabled(''), true);
});

test('isEnabled is on for "true"', () => {
  assert.equal(isEnabled('true'), true);
});

test('isEnabled is off for the usual ways of writing no', () => {
  for (const value of ['false', 'FALSE', ' false ', '0', 'no', 'off']) {
    assert.equal(isEnabled(value), false, value);
  }
});

test('isEnabled stays on for an unrecognised value', () => {
  assert.equal(isEnabled('flase'), true);
});

// Every place that re-encodes video must apply the filter, and it must never
// sit next to "-c:v copy", where ffmpeg would refuse to start.
test('every libx264 encode in the server applies the video filter', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'src', 'server.js'), 'utf8');
  const encodes = server.split(/\r?\n/)
    .map((line, index, lines) => ({ line, previous: lines[index - 1] || '' }))
    .filter(({ line }) => line.includes("'-c:v', 'libx264'"));

  assert.equal(encodes.length, 4);
  for (const { previous } of encodes) assert.match(previous, /\.\.\.videoFilterArgs\(\),/);
});
