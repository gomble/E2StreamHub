'use strict';

// Regression: starting a stream stopped every other stream on the server, so a
// second device or tab knocked the first one off — and both then reconnected
// and kept knocking each other off.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createStreamSlots, viewerKey } = require('../src/lib/stream-slots');

// Stands in for an ffmpeg child process.
function fakeProcess({ exitsOnKill = true } = {}) {
  const process = new EventEmitter();
  process.exitCode = null;
  process.signalCode = null;
  process.killed = false;
  process.kill = () => {
    process.killed = true;
    if (exitsOnKill) setImmediate(() => { process.signalCode = 'SIGTERM'; process.emit('close'); });
  };
  return process;
}

const noWait = () => Promise.resolve();
const makeSlots = (options = {}) => createStreamSlots({ wait: noWait, ...options });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('a second viewer does not stop the first viewer\'s stream', async () => {
  const slots = makeSlots();
  const first = fakeProcess();
  (await slots.claim('alice')).attach(first);

  (await slots.claim('bob')).attach(fakeProcess());

  assert.equal(first.killed, false);
});

test('a viewer switching channel stops their own previous stream', async () => {
  const slots = makeSlots();
  const first = fakeProcess();
  (await slots.claim('alice')).attach(first);

  await slots.claim('alice');

  assert.equal(first.killed, true);
});

test('the new stream is only handed out after the old process has exited', async () => {
  const slots = makeSlots();
  const first = fakeProcess({ exitsOnKill: false });
  (await slots.claim('alice')).attach(first);

  let claimed = false;
  const pending = slots.claim('alice').then(() => { claimed = true; });
  await tick();
  const claimedBeforeExit = claimed;
  first.signalCode = 'SIGTERM';
  first.emit('close');
  await pending;

  assert.equal(claimedBeforeExit, false);
});

test('a process that never exits does not block the viewer forever', async () => {
  const slots = makeSlots({ stopTimeoutMs: 20 });
  (await slots.claim('alice')).attach(fakeProcess({ exitsOnKill: false }));

  const slot = await slots.claim('alice');

  assert.ok(slot);
});

test('a process that already exited is not waited for', async () => {
  const slots = makeSlots();
  const finished = fakeProcess();
  finished.exitCode = 0;
  (await slots.claim('alice')).attach(finished);

  await slots.claim('alice');

  assert.equal(finished.killed, false);
});

test('the pause after a stop is requested with the configured length', async () => {
  const waits = [];
  const slots = createStreamSlots({ settleMs: 300, wait: ms => { waits.push(ms); return Promise.resolve(); } });
  (await slots.claim('alice')).attach(fakeProcess());

  await slots.claim('alice');

  assert.deepEqual(waits, [300]);
});

test('no pause when there was nothing to stop', async () => {
  const waits = [];
  const slots = createStreamSlots({ wait: ms => { waits.push(ms); return Promise.resolve(); } });

  await slots.claim('alice');

  assert.deepEqual(waits, []);
});

test('requests of one viewer are served in order', async () => {
  const slots = makeSlots();
  const order = [];
  const first = await slots.claim('alice');
  const second = slots.claim('alice').then(slot => { order.push('second'); return slot; });
  const third = slots.claim('alice').then(slot => { order.push('third'); return slot; });
  await tick();
  const servedWhileFirstBusy = [...order];

  first.release();
  (await second).release();
  await third;

  assert.deepEqual(servedWhileFirstBusy, []);
  assert.deepEqual(order, ['second', 'third']);
});

test('a waiting request of another viewer is not held up', async () => {
  const slots = makeSlots();
  await slots.claim('alice'); // alice's request is still busy and never released

  const bob = await slots.claim('bob');

  assert.ok(bob);
});

test('a request that ends without a process lets the next one through', async () => {
  const slots = makeSlots();
  const first = await slots.claim('alice');
  first.release();

  assert.ok(await slots.claim('alice'));
});

test('detach forgets the process, so it is not stopped later', async () => {
  const slots = makeSlots();
  const process = fakeProcess();
  const slot = await slots.claim('alice');
  slot.attach(process);
  slot.detach(process);

  await slots.claim('alice');

  assert.equal(process.killed, false);
});

test('detach of an older process leaves the current one in place', async () => {
  const slots = makeSlots();
  const older = fakeProcess();
  const current = fakeProcess();
  const slot = await slots.claim('alice');
  slot.attach(current);
  slot.detach(older);

  await slots.claim('alice');

  assert.equal(current.killed, true);
});

test('a viewer is forgotten once their stream is over', async () => {
  const slots = makeSlots();
  const process = fakeProcess();
  const slot = await slots.claim('alice');
  slot.attach(process);
  slot.detach(process);
  slot.release();

  assert.equal(slots.viewerCount(), 0);
});

test('a viewer with a running stream is remembered after the request is released', async () => {
  const slots = makeSlots();
  const slot = await slots.claim('alice');
  slot.attach(fakeProcess());
  slot.release();

  assert.equal(slots.viewerCount(), 1);
});

test('releasing twice does not corrupt the bookkeeping', async () => {
  const slots = makeSlots();
  const first = await slots.claim('alice');
  const second = slots.claim('alice');
  first.release();
  first.release();
  (await second).release();

  assert.equal(slots.viewerCount(), 0);
});

test('viewerKey separates two pages of the same session', () => {
  assert.notEqual(viewerKey('session1', 'tabA'), viewerKey('session1', 'tabB'));
});

test('viewerKey separates the same page id in different sessions', () => {
  assert.notEqual(viewerKey('session1', 'tabA'), viewerKey('session2', 'tabA'));
});

test('viewerKey falls back to the session when no page id is sent', () => {
  assert.equal(viewerKey('session1', undefined), 'session1:');
});

test('viewerKey ignores a malformed page id', () => {
  assert.equal(viewerKey('session1', 'a b;c'), 'session1:');
  assert.equal(viewerKey('session1', ['x']), 'session1:');
  assert.equal(viewerKey('session1', 'x'.repeat(65)), 'session1:');
});
