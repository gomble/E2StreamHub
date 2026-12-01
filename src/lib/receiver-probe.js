'use strict';

const http = require('node:http');

const MPEG_TS_SYNC_BYTE = 0x47;

/**
 * What the first bytes of a receiver stream connection mean.
 *
 * Enigma2's stream server always answers "200 OK"; whether it can actually
 * provide the channel only shows in the body:
 *  - MPEG-TS data (starts with the sync byte 0x47): the channel is streaming
 *  - an HTTP error line as the body ("HTTP/1.0 400 Bad Request"): it cannot
 *    tune the channel — no free tuner, or the service does not exist
 *  - nothing at all: seen for a second channel on a transponder already in use
 *
 * @param {Buffer | null} firstBytes Null or empty when nothing arrived in time.
 * @returns {'stream' | 'refused' | 'silent' | 'unknown'}
 */
function classifyFirstBytes(firstBytes) {
  if (!firstBytes || firstBytes.length === 0) return 'silent';
  if (firstBytes[0] === MPEG_TS_SYNC_BYTE) return 'stream';
  if (/^HTTP\/1\.[01] [45]\d\d/.test(firstBytes.toString('latin1'))) return 'refused';
  return 'unknown';
}

/**
 * Opens a stream URL just long enough to see whether the receiver delivers it,
 * then closes the connection again.
 *
 * @param {string} url Stream source URL (may contain user:password@).
 * @param {object} [options]
 * @param {number} [options.timeoutMs=4000] How long to wait for the first
 *   bytes; an idle receiver answers within about one second.
 * @returns {Promise<'stream' | 'refused' | 'silent' | 'unknown' | 'unreachable'>}
 *   Never rejects.
 */
function probeSource(url, { timeoutMs = 4000 } = {}) {
  return new Promise(resolve => {
    let settled = false;
    let request = null;
    const finish = verdict => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (request) request.destroy();
      resolve(verdict);
    };
    const timer = setTimeout(() => finish('silent'), timeoutMs);

    try {
      request = http.get(url, response => {
        response.once('data', chunk => finish(classifyFirstBytes(chunk)));
        response.once('end', () => finish('silent'));
        response.once('error', () => finish('silent'));
      });
    } catch {
      return finish('unreachable'); // malformed URL
    }
    request.once('error', () => finish('unreachable'));
  });
}

/**
 * The answer sent to the player when a receiver channel produced no video,
 * or null when the stream should simply be retried.
 *
 * @param {'stream' | 'refused' | 'silent' | 'unknown' | 'unreachable'} verdict
 * @returns {{ status: number, body: { error: string, code: string } } | null}
 */
function playerErrorFor(verdict) {
  if (verdict === 'refused' || verdict === 'silent') {
    return {
      status: 503,
      body: { error: RECEIVER_NOT_DELIVERING, code: 'RECEIVER_NOT_DELIVERING' },
    };
  }
  if (verdict === 'unreachable') {
    return { status: 502, body: { error: RECEIVER_UNREACHABLE, code: 'RECEIVER_UNREACHABLE' } };
  }
  return null;
}

/**
 * How long to wait for the first video before checking on the receiver.
 *
 * ffmpeg delivers nothing until it has analysed the stream for the configured
 * time, plus roughly a second to tune and a second to encode the first
 * fragment (measured: 3–5 s to first picture with a 2 s analyze duration).
 *
 * @param {string | number} analyzeDurationMicros The FFMPEG_ANALYZEDURATION setting.
 * @returns {number} milliseconds
 */
function noVideoDeadlineMs(analyzeDurationMicros) {
  const analyzeMs = Number(analyzeDurationMicros) / 1000;
  const expected = Number.isFinite(analyzeMs) && analyzeMs > 0 ? analyzeMs : 5000; // ffmpeg's own default
  return Math.round(expected + NO_VIDEO_GRACE_MS);
}
const NO_VIDEO_GRACE_MS = 5000;

// Shown to the user as they are (and translated by the page), so they say
// what is known and no more: the receiver does not tell us why.
const RECEIVER_NOT_DELIVERING =
  'The receiver is not delivering this channel. It may be busy with another channel '
  + '(another viewer, a recording or live TV), or the channel is not available.';
const RECEIVER_UNREACHABLE = 'The receiver cannot be reached. Check that it is switched on.';

module.exports = {
  classifyFirstBytes, probeSource, playerErrorFor, noVideoDeadlineMs,
  RECEIVER_NOT_DELIVERING, RECEIVER_UNREACHABLE,
};
