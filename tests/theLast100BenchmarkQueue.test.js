'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { createKernel } = require('../simulation/kernel');
const { VERSION } = require('../games/the-last-100/benchmark');
const { createBenchmarkQueue } = require('../games/the-last-100/benchmark/queue');

function checkpoint({ residents = 100, tick = 0 } = {}) {
  const kernel = createKernel({ seed: 1 });
  const commands = [
    { type: 'create-entity', payload: {} },
    { type: 'open-inventory', payload: { id: 'e1' } },
  ];
  for (let index = 0; index < residents; index += 1) {
    commands.push(
      { type: 'create-entity', payload: {} },
      { type: 'begin-life', payload: { id: 'e' + (index + 2), age: 30, lifespan: 10000 } },
    );
  }
  if (tick > 0) commands.push({ type: 'advance', payload: { ticks: tick } });
  kernel.apply(commands);
  return { bunkerId: 'bunker-1', stockId: 'e1', kernelSave: kernel.saveJson(), checkpointHash: kernel.stateHash() };
}

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-benchmark-queue-'));
  const queues = [];
  t.after(async () => {
    await Promise.all(queues.map((queue) => queue.close()));
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return {
    directory,
    open() {
      const queue = createBenchmarkQueue({ directory });
      queues.push(queue);
      return queue;
    },
  };
}

async function terminal(queue, bunkerId) {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const status = queue.get(bunkerId);
    if (status.status !== 'pending') return status;
    await delay(25);
  }
  assert.fail('Benchmark worker did not finish.');
}

test('reopens the frozen checkpoint and completes on a worker', async (t) => {
  const store = fixture(t);
  const input = checkpoint();
  const first = store.open();
  assert.equal(first.get(input.bunkerId).status, 'missing');
  assert.equal(first.submit(input).status, 'pending');
  assert.equal(first.submit(input).checkpointHash, input.checkpointHash);
  assert.throws(() => first.submit({ ...input, kernelSave: input.kernelSave + ' ' }), {
    code: 'benchmark-job-conflict',
  });
  await first.close();

  const reopened = store.open();
  assert.equal(reopened.get(input.bunkerId).status, 'pending');
  assert.throws(() => reopened.submit(checkpoint({ tick: 1 })), { code: 'benchmark-job-conflict' });
  assert.equal(reopened.resume(input.bunkerId).status, 'pending');
  let mainThreadTurns = 0;
  const timer = setInterval(() => { mainThreadTurns += 1; }, 5);
  let completed;
  try {
    completed = await terminal(reopened, input.bunkerId);
  } finally {
    clearInterval(timer);
  }
  assert.equal(completed.status, 'completed', JSON.stringify(completed));
  assert.equal(completed.result.version, VERSION);
  assert.equal(completed.result.checkpointHash, input.checkpointHash);
  assert.equal(completed.result.initialResidents, 100);
  assert.ok(mainThreadTurns > 1);
  assert.deepEqual(reopened.resume(input.bunkerId), completed);
  assert.deepEqual(reopened.submit(input), completed);
  assert.throws(() => reopened.submit(checkpoint({ tick: 2 })), { code: 'benchmark-job-conflict' });
});

test('rejects invalid eligibility and checkpoint hash before reserving an ID', (t) => {
  const queue = fixture(t).open();
  for (const residents of [99, 101]) {
    const input = checkpoint({ residents });
    assert.throws(() => queue.submit(input), { code: 'population-ineligible' });
    assert.equal(queue.get(input.bunkerId).status, 'missing');
  }
  const input = checkpoint();
  assert.throws(() => queue.submit({ ...input, checkpointHash: 'invalid' }), { code: 'benchmark-checkpoint-mismatch' });
  assert.equal(queue.get(input.bunkerId).status, 'missing');
});

test('a failed evaluation remains retryable on the original checkpoint', async (t) => {
  const store = fixture(t);
  const queue = store.open();
  const input = checkpoint({ tick: Number.MAX_SAFE_INTEGER });
  assert.equal(queue.submit(input).status, 'pending');
  const failed = await terminal(queue, input.bunkerId);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.retryable, true);
  assert.equal(failed.checkpointHash, input.checkpointHash);
  assert.throws(() => queue.submit(checkpoint()), { code: 'benchmark-job-conflict' });
  await queue.close();

  const reopened = store.open();
  assert.equal(reopened.resume(input.bunkerId).status, 'pending');
  const retried = await terminal(reopened, input.bunkerId);
  assert.deepEqual(retried, failed);
});
