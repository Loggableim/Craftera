'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { test } = require('node:test');

const ledgerPath = require.resolve('../games/the-last-100/benchmark/ledger');
const { createBenchmarkLedger } = require(ledgerPath);

function makeDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-benchmark-ledger-'));
  t.after(() => fs.rmSync(directory, { force: true, recursive: true }));
  return directory;
}

test('a committed checkpoint and result survive reopen, replacement data and evaluator changes', (t) => {
  const directory = makeDirectory(t);
  const input = { bunkerId: 'bunker:Alpha.1', stockId: 'e1', kernelSave: { state: { tick: 42 } } };
  let evaluations = 0;
  const ledger = createBenchmarkLedger({ directory, evaluate: ({ kernelSave, stockId }) => {
    evaluations += 1;
    assert.equal(stockId, 'e1');
    kernelSave.state.tick += 1;
    return { benchmarkVersion: 1, ticks: 110 };
  } });

  assert.equal(ledger.get(input.bunkerId), null);
  const first = ledger.submit(input);
  assert.deepEqual(first, {
    schemaVersion: 1,
    bunkerId: input.bunkerId,
    checkpoint: { stockId: 'e1', kernelSave: { state: { tick: 42 } } },
    result: { benchmarkVersion: 1, ticks: 110 },
  });
  assert.equal(input.kernelSave.state.tick, 42);
  assert.deepEqual(ledger.submit({ ...input, kernelSave: { tick: 99 } }), first);
  assert.equal(evaluations, 1);

  const reopened = createBenchmarkLedger({ directory, evaluate: () => assert.fail('already committed') });
  assert.deepEqual(reopened.get(input.bunkerId), first);
  assert.deepEqual(reopened.submit({ bunkerId: input.bunkerId }), first);
});

test('failed evaluation does not spend the submission and IDs do not become paths', (t) => {
  const directory = makeDirectory(t);
  let evaluations = 0;
  const ledger = createBenchmarkLedger({ directory, evaluate: () => {
    if (++evaluations === 1) throw Error('checkpoint rejected');
    return { ticks: 90 };
  } });
  const input = { bunkerId: 'CON', kernelSave: 'serialized checkpoint', stockId: 'e1' };

  for (const bunkerId of ['../leak', 'bunker/1', 'bunker\\1', ' bunker', '', null]) {
    assert.throws(() => ledger.submit({ ...input, bunkerId }), /bunkerId/);
  }
  assert.equal(evaluations, 0);
  assert.throws(() => ledger.submit(input), /checkpoint rejected/);
  assert.equal(ledger.get(input.bunkerId), null);
  assert.deepEqual(fs.readdirSync(directory), []);
  assert.equal(ledger.submit(input).result.ticks, 90);
  assert.equal(ledger.get('con'), null);
  assert.equal(ledger.submit({ ...input, bunkerId: 'con' }).bunkerId, 'con');
});

test('a result serialization failure leaves the slot unused', (t) => {
  const directory = makeDirectory(t);
  const input = { bunkerId: 'bunker-2', kernelSave: { tick: 10 }, stockId: 'e1' };
  const ledger = createBenchmarkLedger({ directory, evaluate: () => ({ ticks: 9n }) });

  assert.throws(() => ledger.submit(input), /BigInt/);
  assert.equal(ledger.get(input.bunkerId), null);
  assert.deepEqual(fs.readdirSync(directory), []);
  assert.equal(createBenchmarkLedger({ directory, evaluate: () => ({ ticks: 9 }) }).submit(input).result.ticks, 9);
});

test('a process crash after staging cannot publish a partial row or spend the submission', (t) => {
  const directory = makeDirectory(t);
  const input = { bunkerId: 'staged-crash', kernelSave: { tick: 10 }, stockId: 'e1' };
  const script = `
    const fs = require('node:fs');
    const { createBenchmarkLedger } = require(process.env.LEDGER_MODULE);
    fs.linkSync = () => process.exit(71);
    const ledger = createBenchmarkLedger({ directory: process.env.LEDGER_TEST_DIR, evaluate: () => ({ ticks: 48 }) });
    ledger.submit(JSON.parse(process.env.LEDGER_TEST_INPUT));
  `;
  const child = spawnSync(process.execPath, ['-e', script], {
    env: { ...process.env, LEDGER_MODULE: ledgerPath, LEDGER_TEST_DIR: directory, LEDGER_TEST_INPUT: JSON.stringify(input) },
    timeout: 5000,
  });
  assert.equal(child.status, 71, child.stderr?.toString());
  assert.deepEqual(fs.readdirSync(directory).map((file) => path.extname(file)), ['.tmp']);

  const ledger = createBenchmarkLedger({ directory, evaluate: () => ({ ticks: 55 }) });
  assert.equal(ledger.get(input.bunkerId), null);
  assert.equal(ledger.submit(input).result.ticks, 55);
  assert.equal(ledger.get(input.bunkerId).result.ticks, 55);
});

test('concurrent processes publish one complete checkpoint and both read the winning row', async (t) => {
  const directory = makeDirectory(t);
  const script = `
    const fs = require('node:fs');
    const path = require('node:path');
    const { createBenchmarkLedger } = require(process.env.LEDGER_MODULE);
    const directory = process.env.LEDGER_TEST_DIR;
    const peer = Number(process.env.LEDGER_PEER);
    const ledger = createBenchmarkLedger({ directory, evaluate: () => {
      fs.writeFileSync(path.join(directory, 'ready-' + peer), '');
      const deadline = Date.now() + 5000;
      while (!fs.existsSync(path.join(directory, 'ready-' + (3 - peer)))) {
        if (Date.now() > deadline) throw Error('peer did not reach evaluation');
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      }
      return { answer: peer };
    } });
    console.log(JSON.stringify(ledger.submit({ bunkerId: 'same', stockId: 'e1', kernelSave: { peer } })));
  `;

  function run(peer) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['-e', script], {
        env: { ...process.env, LEDGER_MODULE: ledgerPath, LEDGER_TEST_DIR: directory, LEDGER_PEER: String(peer) },
      });
      let output = '';
      let errors = '';
      child.stdout.setEncoding('utf8').on('data', (data) => { output += data; });
      child.stderr.setEncoding('utf8').on('data', (data) => { errors += data; });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code !== 0) {
          reject(Error(errors || `Child exited with ${code}`));
          return;
        }
        try {
          resolve(JSON.parse(output));
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  const [first, second] = await Promise.all([run(1), run(2)]);
  assert.deepEqual(first, second);
  assert.equal(first.checkpoint.kernelSave.peer, first.result.answer);
  assert.deepEqual(createBenchmarkLedger({ directory }).get('same'), first);
  assert.equal(fs.readdirSync(directory).filter((file) => file.endsWith('.json')).length, 1);
  assert.equal(fs.readdirSync(directory).filter((file) => file.endsWith('.tmp')).length, 0);
});
