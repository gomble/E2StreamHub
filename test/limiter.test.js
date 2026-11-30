'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLimiter } = require('../src/lib/limiter');

// A task whose completion the test controls.
function deferredTask(log, name) {
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const task = async () => { log.push(`start ${name}`); await done; log.push(`end ${name}`); return name; };
  return { task, finish };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('runs tasks immediately while below the limit', async () => {
  const log = [];
  const run = createLimiter(2);
  const a = deferredTask(log, 'a');
  const b = deferredTask(log, 'b');

  run(a.task); run(b.task);
  await tick();

  assert.deepEqual(log, ['start a', 'start b']);
  a.finish(); b.finish();
});

test('holds back tasks above the limit until a slot frees up', async () => {
  const log = [];
  const run = createLimiter(1);
  const a = deferredTask(log, 'a');
  const b = deferredTask(log, 'b');

  run(a.task); const second = run(b.task);
  await tick();
  const startedBeforeRelease = [...log];
  a.finish(); b.finish();
  await second;

  assert.deepEqual(startedBeforeRelease, ['start a']);
  assert.deepEqual(log, ['start a', 'end a', 'start b', 'end b']);
});

test('starts waiting tasks in the order they were queued', async () => {
  const log = [];
  const run = createLimiter(1);
  const tasks = ['a', 'b', 'c'].map(name => deferredTask(log, name));

  const results = tasks.map(t => run(t.task));
  tasks.forEach(t => t.finish());
  await Promise.all(results);

  assert.deepEqual(log.filter(line => line.startsWith('start')), ['start a', 'start b', 'start c']);
});

test('resolves with the task result', async () => {
  const run = createLimiter(1);

  assert.equal(await run(async () => 42), 42);
});

test('rejects with the task error and still frees the slot', async () => {
  const run = createLimiter(1);

  await assert.rejects(run(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(await run(async () => 'next'), 'next');
});

test('rejects a non-positive limit', () => {
  assert.throws(() => createLimiter(0), RangeError);
});
