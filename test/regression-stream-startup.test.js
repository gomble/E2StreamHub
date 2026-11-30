'use strict';

// Regression: channels took ~11 s to start because ffmpeg was told to analyse
// the stream for 10 s, and it always uses the full time on receiver streams.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, login } = require('./helpers/server');

let server;
let settings;

before(async () => {
  server = await startServer();
  const cookie = await login(server.baseUrl);
  const res = await fetch(`${server.baseUrl}/api/appsettings`, { headers: { Cookie: cookie } });
  settings = await res.json();
});
after(async () => { await server.stop(); });

test('default analyze duration keeps channel start-up to a few seconds', () => {
  const analyzeSeconds = Number(settings.FFMPEG_ANALYZEDURATION) / 1_000_000;

  assert.ok(analyzeSeconds >= 1, 'below 1 s the frame rate was misdetected');
  assert.ok(analyzeSeconds <= 3, 'this value is the start-up delay');
});

test('default probe size is large enough not to cut the analysis short on HD', () => {
  // An HD channel runs at roughly 10–15 Mbit/s ≈ 1.5 MB per second.
  const analyzeSeconds = Number(settings.FFMPEG_ANALYZEDURATION) / 1_000_000;

  assert.ok(Number(settings.FFMPEG_PROBESIZE) >= analyzeSeconds * 2_000_000);
});

test('an explicitly configured analyze duration still wins', async () => {
  const custom = await startServer({ FFMPEG_ANALYZEDURATION: '7000000' });
  try {
    const cookie = await login(custom.baseUrl);
    const res = await fetch(`${custom.baseUrl}/api/appsettings`, { headers: { Cookie: cookie } });

    assert.equal((await res.json()).FFMPEG_ANALYZEDURATION, '7000000');
  } finally {
    await custom.stop();
  }
});
