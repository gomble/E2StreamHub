'use strict';

// Starts the real server as a child process on a free port, so tests exercise
// the same HTTP/WebSocket stack a browser talks to.

const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');

const SERVER_ENTRY = path.join(__dirname, '..', '..', 'src', 'server.js');
const STARTUP_TIMEOUT_MS = 10000;

const TEST_USERNAME = 'tester';
const TEST_PASSWORD = 'correct-horse-battery';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(extraEnv = {}) {
  const port = await getFreePort();
  // Nothing listens on this port: receiver calls fail fast instead of
  // reaching a real device.
  const closedPort = await getFreePort();
  const child = spawn(process.execPath, [SERVER_ENTRY], {
    env: {
      ...process.env,
      PORT: String(port),
      ENIGMA2_HOST: '127.0.0.1',
      ENIGMA2_PORT: String(closedPort),
      ENIGMA2_SSH_PORT: String(closedPort),
      ENIGMA2_USER: 'root',
      ENIGMA2_PASSWORD: 'receiver-secret',
      APP_USERNAME: TEST_USERNAME,
      APP_PASSWORD: TEST_PASSWORD,
      SESSION_SECRET: 'test-session-secret',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Server did not start in time. Output:\n${output}`)),
      STARTUP_TIMEOUT_MS,
    );
    const onData = chunk => {
      output += chunk.toString();
      if (output.includes('E2StreamHub running')) { clearTimeout(timer); resolve(); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}. Output:\n${output}`));
    });
  });

  return {
    port,
    baseUrl: `http://127.0.0.1:${port}`,
    getOutput: () => output,
    stop: () => new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', () => resolve());
      child.kill();
    }),
  };
}

// Logs in and returns the session cookie ("name=value") for follow-up requests.
async function login(baseUrl, username = TEST_USERNAME, password = TEST_PASSWORD) {
  const res = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error(`Login failed: HTTP ${res.status}`);
  const setCookie = res.headers.getSetCookie()[0];
  if (!setCookie) throw new Error('Login did not set a session cookie');
  return setCookie.split(';')[0];
}

module.exports = { startServer, login, getFreePort, TEST_USERNAME, TEST_PASSWORD };
