'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { createSidecarServer } = require('../games/the-last-100/host/sidecar');
const { allocateBunkerId } = require('../games/the-last-100/host/sidecar/bunkerIdentity');
const { livingIds } = require('../games/the-last-100/host/dayCycle');
const { loadKernel, sha256Hex } = require('../simulation/kernel');
const { catalogLife, readCalendarId } = require('../games/the-last-100/host/calendar');
const { VERSION_V2 } = require('../games/the-last-100/benchmark');

function addResidents(session, count, reserve = 0) {
  const saved = JSON.parse(session.saveCheckpoint());
  const kernel = loadKernel(saved.state.kernel);
  const life = catalogLife(30, 90, readCalendarId(kernel.exportState(), saved.state.scenario.stockId));
  for (let total = livingIds(kernel.exportState()).length; total < count; total += 1) {
    const [{ entityId: id }] = kernel.apply([{ type: 'create-entity', payload: {} }]);
    kernel.apply([{ type: 'begin-life', payload: { id, ...life } }]);
  }
  if (reserve > 0) {
    for (const resource of ['food', 'water', 'oxygen']) {
      kernel.apply([{ type: 'produce', payload: { id: saved.state.scenario.stockId, resource, amount: reserve } }]);
    }
  }
  saved.state.kernel = kernel.save();
  saved.digest = sha256Hex(JSON.stringify(saved.state));
  session.loadCheckpoint(JSON.stringify(saved));
}

function storage(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-sidecar-benchmark-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, 'run.json');
}

async function start(t, checkpointPath) {
  const server = createSidecarServer({ checkpointPath, port: 0, writeLiveEvent: false });
  const { url } = await server.listen();
  let stopped = false;
  async function close() {
    if (!stopped) {
      stopped = true;
      await server.close();
    }
  }
  t.after(close);
  async function request(route, options) {
    const response = await fetch(url + route, options);
    return { status: response.status, data: await response.json() };
  }
  return {
    session: server.session,
    close,
    snapshot: async () => (await request('/snapshot')).data,
    command: (type, options = {}) => request('/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, ...options }),
    }),
  };
}

test('live eligibility uses kernel residents and requires a saved bunker', async (t) => {
  const ephemeral = await start(t);
  addResidents(ephemeral.session, 100);
  assert.deepEqual((await ephemeral.snapshot()).benchmark, { status: 'unavailable', population: 100 });
  assert.equal((await ephemeral.command('submit-benchmark')).data.error.code, 'benchmark-unavailable');
  await ephemeral.close();

  const saved = await start(t, storage(t));
  for (const population of [99, 101]) {
    addResidents(saved.session, population);
    const projected = await saved.snapshot();
    assert.deepEqual(projected.benchmark, { status: 'ineligible', population });
    const denied = await saved.command('submit-benchmark', { expectedBunkerId: projected.bunkerId });
    assert.equal(denied.status, 400);
    assert.equal(denied.data.error.code, 'population-ineligible');
  }
  await saved.close();
});

test('a stale benchmark view cannot reserve a bunker after advance or restore', async (t) => {
  const checkpointPath = storage(t);
  const host = await start(t, checkpointPath);
  addResidents(host.session, 100, 9000);
  const ready = (await host.command('resume')).data;
  assert.equal(ready.benchmark.status, 'eligible');
  assert.equal((await host.command('save-checkpoint', { name: 'before' })).status, 200);
  const request = {
    expectedBunkerId: ready.bunkerId,
    expectedSessionEpoch: ready.sessionEpoch,
    expectedCheckpointHash: ready.stateHash,
  };

  const advanced = (await host.command('advance', { ticks: 1 })).data;
  assert.notEqual(advanced.stateHash, ready.stateHash);
  const advancedSave = fs.readFileSync(checkpointPath);
  const changed = await host.command('submit-benchmark', request);
  assert.equal(changed.status, 400);
  assert.equal(changed.data.error.code, 'benchmark-checkpoint-mismatch');
  assert.equal((await host.snapshot()).benchmark.status, 'eligible');
  assert.deepEqual(fs.readFileSync(checkpointPath), advancedSave);

  const restored = (await host.command('restore-checkpoint', { name: 'before' })).data;
  assert.equal(restored.stateHash, ready.stateHash);
  assert.notEqual(restored.sessionEpoch, ready.sessionEpoch);
  const restoredSave = fs.readFileSync(checkpointPath);
  const stale = await host.command('submit-benchmark', request);
  assert.equal(stale.status, 400);
  assert.equal(stale.data.error.code, 'session-epoch-mismatch');
  assert.equal((await host.snapshot()).benchmark.status, 'eligible');
  assert.deepEqual(fs.readFileSync(checkpointPath), restoredSave);
});

test('one frozen submission survives concurrent advance, restart and named restore', async (t) => {
  const checkpointPath = storage(t);
  const first = await start(t, checkpointPath);
  addResidents(first.session, 100, 9000);
  const ready = (await first.command('resume')).data;
  const expectedBunkerId = ready.bunkerId;
  assert.deepEqual(ready.benchmark, { status: 'eligible', population: 100 });
  assert.equal((await first.command('save-checkpoint', { name: 'before' })).status, 200);

  for (const options of [{}, { expectedBunkerId: allocateBunkerId() }]) {
    const refused = await first.command('submit-benchmark', options);
    assert.equal(refused.status, 400);
    assert.equal(refused.data.error.code, 'benchmark-bunker-mismatch');
  }
  const supplied = await first.command('submit-benchmark', {
    expectedBunkerId, bunkerId: expectedBunkerId, kernelSave: {},
  });
  assert.equal(supplied.status, 400);
  assert.equal(supplied.data.error.code, 'benchmark-invalid-input');
  assert.equal((await first.snapshot()).benchmark.status, 'eligible');

  const savedBeforeSubmit = fs.readFileSync(checkpointPath, 'utf8');
  const submission = { expectedBunkerId, expectedSessionEpoch: ready.sessionEpoch, expectedCheckpointHash: ready.stateHash };
  const submitted = await first.command('submit-benchmark', submission);
  assert.equal(submitted.status, 200);
  assert.equal(submitted.data.benchmark.status, 'pending');
  assert.equal(submitted.data.benchmark.checkpointHash, ready.stateHash);
  assert.equal(submitted.data.commandCount, ready.commandCount);
  assert.equal(fs.readFileSync(checkpointPath, 'utf8'), savedBeforeSubmit);

  const [advanced, reissued] = await Promise.all([
    first.command('advance', { ticks: 1 }),
    first.command('submit-benchmark', submission),
  ]);
  assert.equal(advanced.status, 200);
  assert.equal(advanced.data.benchmark.status, 'pending');
  assert.equal(reissued.status, 200);
  assert.notEqual(advanced.data.stateHash, ready.stateHash);
  assert.equal(reissued.data.benchmark.checkpointHash, ready.stateHash);
  await first.close();

  const reopened = await start(t, checkpointPath);
  let snapshot;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    snapshot = await reopened.snapshot();
    if (snapshot.benchmark.status !== 'pending') break;
    await delay(25);
  }
  assert.equal(snapshot.stateHash, advanced.data.stateHash);
  assert.equal(snapshot.benchmark.status, 'completed', JSON.stringify(snapshot.benchmark));
  const result = snapshot.benchmark.result;
  assert.equal(result.checkpointHash, ready.stateHash);
  assert.equal(result.initialResidents, 100);
  assert.equal(result.version, VERSION_V2);
  const replay = await reopened.command('submit-benchmark', { expectedBunkerId });
  assert.deepEqual(replay.data.benchmark.result, result);
  assert.equal(replay.data.commandCount, snapshot.commandCount);

  addResidents(reopened.session, 101);
  const afterGrowth = await reopened.command('submit-benchmark', { expectedBunkerId });
  assert.equal(afterGrowth.data.benchmark.population, 101);
  assert.deepEqual(afterGrowth.data.benchmark.result, result);

  const reset = (await reopened.command('reset')).data;
  assert.notEqual(reset.bunkerId, expectedBunkerId);
  assert.equal(reset.benchmark.status, 'ineligible');
  const stale = await reopened.command('submit-benchmark', { expectedBunkerId });
  assert.equal(stale.data.error.code, 'benchmark-bunker-mismatch');

  const restored = await reopened.command('restore-checkpoint', { name: 'before' });
  assert.equal(restored.data.bunkerId, expectedBunkerId);
  assert.equal(restored.data.stateHash, ready.stateHash);
  assert.deepEqual(restored.data.benchmark.result, result);
  await reopened.close();
});

test('restoring a named bunker starts its interrupted pending job', async (t) => {
  const checkpointPath = storage(t);
  const first = await start(t, checkpointPath);
  addResidents(first.session, 100, 9000);
  const before = (await first.command('save-checkpoint', { name: 'first-bunker' })).data;
  const submitted = await first.command('submit-benchmark', { expectedBunkerId: before.bunkerId });
  assert.equal(submitted.data.benchmark.status, 'pending');

  const reset = (await first.command('reset')).data;
  assert.notEqual(reset.bunkerId, before.bunkerId);
  await first.close();

  const reopened = await start(t, checkpointPath);
  assert.equal((await reopened.snapshot()).benchmark.status, 'ineligible');
  const restored = await reopened.command('restore-checkpoint', { name: 'first-bunker' });
  assert.equal(restored.data.benchmark.status, 'pending');

  let snapshot;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    snapshot = await reopened.snapshot();
    if (snapshot.benchmark.status !== 'pending') break;
    await delay(25);
  }
  assert.equal(snapshot.benchmark.status, 'completed', JSON.stringify(snapshot.benchmark));
  assert.equal(snapshot.benchmark.result.checkpointHash, before.stateHash);
  await reopened.close();
});

test('local ranking shows committed current-version results with shared ranks', async (t) => {
  const checkpointPath = storage(t);
  const local = await start(t, checkpointPath);
  const initial = await local.snapshot();
  const empty = await local.command('benchmark-ranking');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.data.benchmarkRanking, {
    scope: 'local', version: VERSION_V2, entries: [],
  });
  assert.equal(empty.data.commandCount, initial.commandCount);
  assert.equal(fs.existsSync(checkpointPath + '.benchmark'), false);

  const submissions = [];
  for (const reserve of [1500, 1500, 0, 0, 0, 0]) {
    const ready = (await local.command('reset')).data;
    addResidents(local.session, 100, reserve);
    const started = await local.command('submit-benchmark', { expectedBunkerId: ready.bunkerId });
    assert.equal(started.status, 200);
    let status;
    for (let attempt = 0; attempt < 400; attempt += 1) {
      status = (await local.snapshot()).benchmark;
      if (status.status !== 'pending') break;
      await delay(25);
    }
    assert.equal(status.status, 'completed', JSON.stringify(status));
    submissions.push({ bunkerId: ready.bunkerId, survivalTicks: status.result.survivalTicks });
  }
  const [first, second, third, pending, older, damaged] = submissions;
  assert.equal(first.survivalTicks, second.survivalTicks);
  assert.ok(first.survivalTicks > third.survivalTicks);

  const jobDir = path.join(checkpointPath + '.benchmark', 'jobs');
  const resultsDir = path.join(checkpointPath + '.benchmark', 'results');
  const file = (directory, entry) => path.join(directory, sha256Hex(entry.bunkerId) + '.json');
  fs.unlinkSync(file(resultsDir, pending));
  const olderJobPath = file(jobDir, older);
  const olderJob = JSON.parse(fs.readFileSync(olderJobPath, 'utf8'));
  olderJob.job.version = 'last100-survival-v0';
  olderJob.digest = sha256Hex(JSON.stringify(olderJob.job));
  fs.writeFileSync(olderJobPath, JSON.stringify(olderJob));
  const olderResultPath = file(resultsDir, older);
  const olderResult = JSON.parse(fs.readFileSync(olderResultPath, 'utf8'));
  olderResult.result.version = 'last100-survival-v0';
  fs.writeFileSync(olderResultPath, JSON.stringify(olderResult));
  const damagedPath = file(resultsDir, damaged);
  const damagedRow = JSON.parse(fs.readFileSync(damagedPath, 'utf8'));
  damagedRow.result.survivalTicks += 1;
  fs.writeFileSync(damagedPath, JSON.stringify(damagedRow));
  fs.writeFileSync(path.join(jobDir, '0'.repeat(64) + '.json'), 'null');

  const before = await local.snapshot();
  const beforeAutosave = fs.readFileSync(checkpointPath, 'utf8');
  const ranking = await local.command('benchmark-ranking');
  assert.equal(ranking.status, 200);
  assert.deepEqual(ranking.data.benchmarkRanking, {
    scope: 'local',
    version: VERSION_V2,
    entries: [
      ...[first, second].sort((a, b) => a.bunkerId.localeCompare(b.bunkerId))
        .map((entry) => ({ rank: 1, ...entry })),
      { rank: 3, ...third },
    ],
  });
  assert.equal(ranking.data.commandCount, before.commandCount);
  assert.equal(ranking.data.stateHash, before.stateHash);
  assert.equal(fs.readFileSync(checkpointPath, 'utf8'), beforeAutosave);
  await local.close();
});
