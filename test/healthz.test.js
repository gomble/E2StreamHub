'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startServer } = require('./helpers/server');

const REPO_ROOT = path.join(__dirname, '..');

let server;

before(async () => { server = await startServer(); });
after(async () => { await server.stop(); });

test('healthz answers 200 without a login', async () => {
  const res = await fetch(`${server.baseUrl}/healthz`);

  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('healthz does not depend on the receiver being reachable', async () => {
  // The test server points at a closed port, so the receiver is "down" here.
  const started = Date.now();
  const res = await fetch(`${server.baseUrl}/healthz`);

  assert.equal(res.status, 200);
  assert.ok(Date.now() - started < 1000);
});

test('healthz is not cached', async () => {
  const res = await fetch(`${server.baseUrl}/healthz`);

  assert.match(res.headers.get('cache-control'), /no-store/);
});

test('healthz answers while the setup wizard is still pending', async () => {
  const fresh = await startServer({ ENIGMA2_HOST: '' });
  try {
    const res = await fetch(`${fresh.baseUrl}/healthz`, { redirect: 'manual' });

    assert.equal(res.status, 200);
  } finally {
    await fresh.stop();
  }
});

// Regression: the Dockerfile declared port 3000 while the server listens on 2000.
test('the Dockerfile exposes and health-checks the port the server listens on', () => {
  const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
  const server = fs.readFileSync(path.join(REPO_ROOT, 'src', 'server.js'), 'utf8');
  const defaultPort = server.match(/process\.env\.PORT \|\| (\d+)/)[1];

  assert.match(dockerfile, new RegExp(`^EXPOSE ${defaultPort}$`, 'm'));
  assert.match(dockerfile, new RegExp(`\\$\\{PORT:-${defaultPort}\\}/healthz`));
});

test('the container does not run the app as root', () => {
  const entrypoint = fs.readFileSync(path.join(REPO_ROOT, 'docker-entrypoint.sh'), 'utf8');

  assert.match(entrypoint, /exec su-exec node "\$@"/);
});

test('the entrypoint script has Unix line endings in the repository', () => {
  const attributes = fs.readFileSync(path.join(REPO_ROOT, '.gitattributes'), 'utf8');

  assert.match(attributes, /^\*\.sh text eol=lf$/m);
});

test('the image installs exactly the locked dependency versions', () => {
  const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');

  assert.match(dockerfile, /npm ci --omit=dev/);
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'package-lock.json')));
});
