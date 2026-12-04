'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createSidecarServer, createSidecarSession } = require('../games/the-last-100/host/sidecar');
const { sha256Hex } = require('../simulation/kernel');

function command(url, body) {
  return fetch(`${url}/command`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('desktop checkpoint restores inventory and incidents across a sidecar restart', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-checkpoint-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const checkpointPath = path.join(directory, 'run.json');
  const options = { seed: 11, checkpointPath, port: 0, writeLiveEvent: false };
  const first = createSidecarServer(options);
  const initial = await first.listen();
  let midpoint;
  const crawl = { type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 };
  const buildStorage = { type: 'expand-spend', roomId: 'room.storage' };
  try {
    for (const body of [
      {
        type: 'accept-crew',
        residents: [
          { archetype: 'generalist', displayName: 'Ash' },
          { archetype: 'generalist', displayName: 'Rook' },
          { archetype: 'generalist', displayName: 'Mira' },
          { archetype: 'expert', displayName: 'Holt' },
          { archetype: 'generalist', displayName: 'Sable' },
        ],
      },
      { type: 'resume' },
      { type: 'minigame-reward', result: { minigameId: 'minigame.scavenge', score: 80 } },
      ...Array(8).fill(crawl),
      buildStorage,
      { type: 'event-draw', eventId: 'event.refugee-at-door' },
      { type: 'event-choose', eventId: 'event.refugee-at-door', choiceId: 'admit' },
      { type: 'event-draw', eventId: 'event.raid-warning' },
    ]) {
      const response = await command(initial.url, body);
      const result = await response.json();
      assert.equal(response.status, 200, `${body.type}: ${JSON.stringify(result.error)}`);
    }
    midpoint = first.session.snapshot();
    assert.ok(midpoint.materials.gold > 0);
    assert.ok(midpoint.builtRoomIds.includes('room.storage'));
    assert.equal(midpoint.eventJournal.pendingCount, 1);
    assert.ok(midpoint.eventJournal.pendingConsequenceCount > 0);
  } finally {
    await first.close();
  }

  const restored = createSidecarServer({ ...options, seed: 1 }).session;
  const restartedSnapshot = restored.snapshot();
  assert.notEqual(restartedSnapshot.sessionEpoch, midpoint.sessionEpoch);
  assert.deepEqual({ ...restartedSnapshot, sessionEpoch: midpoint.sessionEpoch }, midpoint);
  const fileAtMidpoint = fs.readFileSync(checkpointPath, 'utf8');
  assert.throws(() => restored.command(buildStorage), { code: 'already-built' });
  assert.equal(fs.readFileSync(checkpointPath, 'utf8'), fileAtMidpoint);
  for (const body of [
    { type: 'event-choose', eventId: 'event.raid-warning', choiceId: 'deterrent' },
    { type: 'advance', ticks: 24 },
    { type: 'event-advance-day', days: 4 },
    { type: 'event-draw' },
  ]) {
    const replayed = restored.command(body);
    const original = first.session.command(body);
    assert.notEqual(replayed.sessionEpoch, original.sessionEpoch);
    assert.deepEqual({ ...replayed, sessionEpoch: original.sessionEpoch }, original);
  }
  assert.notEqual(restored.snapshot().stateHash, midpoint.stateHash);
});

test('a failed checkpoint write rolls back the desktop command', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-checkpoint-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const checkpointPath = path.join(directory, 'run.json');
  const sidecar = createSidecarServer({ checkpointPath, port: 0, writeLiveEvent: false });
  const initial = await sidecar.listen();
  try {
    const before = sidecar.session.snapshot();
    fs.rmSync(checkpointPath);
    fs.mkdirSync(checkpointPath);
    const failed = await command(initial.url, { type: 'resume' });
    assert.equal(failed.status, 500);
    assert.equal((await failed.json()).error.code, 'checkpoint-write-failed');
    assert.deepEqual(sidecar.session.snapshot(), before);
    assert.deepEqual(fs.readdirSync(directory), ['run.json']);

    fs.rmdirSync(checkpointPath);
    const retried = await command(initial.url, { type: 'resume' });
    assert.equal(retried.status, 200);
    assert.equal((await retried.json()).commandCount, before.commandCount + 1);
    assert.ok(fs.statSync(checkpointPath).isFile());
  } finally {
    await sidecar.close();
  }
});

test('a saved bunker keeps its identity until reset and restores it with a named checkpoint', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-bunker-id-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const options = { seed: 11, checkpointPath: path.join(directory, 'run.json'), writeLiveEvent: false };
  const session = createSidecarSession(options);
  const initial = session.snapshot();
  assert.match(initial.bunkerId, /^[0-9a-f-]{36}$/);
  assert.equal(createSidecarSession(options).snapshot().bunkerId, initial.bunkerId);
  assert.equal(session.command({ type: 'accept-crew' }).bunkerId, initial.bunkerId);
  session.command({ type: 'save-checkpoint', name: 'first' });
  const second = session.command({ type: 'reset' });
  assert.notEqual(second.bunkerId, initial.bunkerId);
  assert.equal(second.stateHash, initial.stateHash);
  assert.equal(createSidecarSession(options).snapshot().bunkerId, second.bunkerId);
  assert.equal(session.command({ type: 'restore-checkpoint', name: 'first' }).bunkerId, initial.bunkerId);
  assert.equal(createSidecarSession(options).snapshot().bunkerId, initial.bunkerId);
});

test('legacy active and named checkpoints share one family identity even after a reset', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-legacy-bunker-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const checkpointPath = path.join(directory, 'run.json');
  const options = { checkpointPath, writeLiveEvent: false };
  const original = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const legacy = JSON.parse(original.saveCheckpoint());
  delete legacy.state.bunkerId;
  legacy.digest = sha256Hex(JSON.stringify(legacy.state));
  fs.writeFileSync(checkpointPath, JSON.stringify(legacy));
  fs.mkdirSync(`${checkpointPath}.slots`);
  fs.writeFileSync(path.join(`${checkpointPath}.slots`, 'slot-legacy.json'), JSON.stringify(legacy));

  const session = createSidecarSession(options);
  const initial = session.snapshot();
  assert.match(initial.bunkerId, /^[0-9a-f-]{36}$/);
  assert.equal(initial.stateHash, original.snapshot().stateHash);
  assert.equal(createSidecarSession(options).snapshot().bunkerId, initial.bunkerId);
  assert.notEqual(session.command({ type: 'reset' }).bunkerId, initial.bunkerId);
  const restored = session.command({ type: 'restore-checkpoint', name: 'legacy' });
  assert.equal(restored.bunkerId, initial.bunkerId);
  assert.equal(restored.stateHash, initial.stateHash);
  assert.equal(createSidecarSession(options).snapshot().bunkerId, initial.bunkerId);
});

test('rejects a corrupt checkpoint without replacing the live session', () => {
  const session = createSidecarSession({ writeLiveEvent: false });
  session.command({ type: 'resume' });
  const before = session.snapshot();
  const checkpoint = JSON.parse(session.saveCheckpoint());
  checkpoint.state.paused = true;
  assert.throws(() => session.loadCheckpoint(JSON.stringify(checkpoint)), { code: 'invalid-checkpoint' });
  assert.deepEqual(session.snapshot(), before);
});

test('named checkpoints are immutable and can restore the host through commands', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-checkpoint-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const checkpointPath = path.join(directory, 'run.json');
  const options = { checkpointPath, port: 0, writeLiveEvent: false };
  const sidecar = createSidecarServer(options);
  const { url } = await sidecar.listen();
  async function send(type, name) {
    const response = await command(url, { type, name });
    return { status: response.status, data: await response.json() };
  }
  try {
    await send('resume');
    const midpoint = sidecar.session.snapshot();
    assert.equal(midpoint.manualCheckpoints, true);
    const autosave = fs.readFileSync(checkpointPath, 'utf8');
    assert.equal((await send('save-checkpoint', '../run')).data.error.code, 'invalid-checkpoint-name');
    assert.equal((await send('save-checkpoint', 'Morning')).status, 200);
    assert.deepEqual(sidecar.session.snapshot(), { ...midpoint, checkpointSlots: ['morning'] });
    assert.equal(fs.readFileSync(checkpointPath, 'utf8'), autosave);

    await send('advance');
    const advanced = sidecar.session.snapshot();
    assert.notEqual(advanced.stateHash, midpoint.stateHash);
    assert.equal((await send('save-checkpoint', 'morning')).data.error.code, 'checkpoint-exists');
    assert.equal((await send('restore-checkpoint', 'missing')).data.error.code, 'checkpoint-not-found');
    const activeAutosave = fs.readFileSync(checkpointPath, 'utf8');
    fs.writeFileSync(path.join(`${checkpointPath}.slots`, 'slot-corrupt.json'), '{');
    assert.equal((await send('restore-checkpoint', 'corrupt')).data.error.code, 'invalid-checkpoint');
    assert.deepEqual(sidecar.session.snapshot(), { ...advanced, checkpointSlots: ['corrupt', 'morning'] });
    assert.equal(fs.readFileSync(checkpointPath, 'utf8'), activeAutosave);

    const restored = await send('restore-checkpoint', 'Morning');
    assert.equal(restored.status, 200);
    assert.equal(restored.data.stateHash, midpoint.stateHash);
    assert.notEqual(restored.data.sessionEpoch, midpoint.sessionEpoch);
    assert.deepEqual(sidecar.session.snapshot(), { ...midpoint, sessionEpoch: restored.data.sessionEpoch, checkpointSlots: ['corrupt', 'morning'] });
    const restarted = createSidecarServer(options).session.snapshot();
    assert.notEqual(restarted.sessionEpoch, restored.data.sessionEpoch);
    assert.deepEqual(restarted, { ...midpoint, sessionEpoch: restarted.sessionEpoch, checkpointSlots: ['corrupt', 'morning'] });
  } finally {
    await sidecar.close();
  }
});
