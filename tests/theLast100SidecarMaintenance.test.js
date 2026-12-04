'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar');

test('generator produces power, wears out and is repaired once using recovered parts', () => {
  const session = createSidecarSession({ seed: 11, eventDrawChance: 0, writeLiveEvent: false });
  const initial = session.snapshot();
  const run = (expectedTick) => session.command({ type: 'run-generator', expectedTick });
  const repair = (expectedTick) => session.command({ type: 'repair-generator', expectedTick });
  assert.equal(initial.generator.condition, 4);
  assert.throws(() => repair(initial.tick), { code: 'generator-intact' });
  const first = run(initial.tick);
  assert.equal(first.tick, initial.tick + 1);
  assert.equal(first.generator.condition, 3);
  assert.equal(first.chipDeltas.power, 1);
  assert.throws(() => run(initial.tick), { code: 'stale-tick' });

  let running = first;
  for (let cycle = 0; cycle < 3; cycle += 1) running = run(running.tick);
  assert.equal(running.generator.status, 'down');
  assert.throws(() => run(running.tick), { code: 'generator-down' });
  assert.throws(() => repair(running.tick), { code: 'insufficient-materials' });
  assert.deepEqual(session.snapshot(), Object.fromEntries(Object.entries(running)
    .filter(([key]) => !['command', 'feedback', 'chipDeltas', 'appliedToKernel'].includes(key))));

  for (let expedition = 0; expedition < 2; expedition += 1) {
    session.command({ type: 'minigame-reward', minigameId: 'minigame.scavenge', score: 80 });
  }
  const before = session.snapshot();
  const saved = session.saveCheckpoint();
  const repaired = repair(before.tick);
  assert.equal(repaired.generator.status, 'up');
  assert.equal(repaired.generator.condition, 4);
  assert.equal(repaired.tick, before.tick + 4);
  assert.equal(repaired.materials['spare-parts'], before.materials['spare-parts'] - 4);
  assert.equal(repaired.command.detail.daysApplied, 1);
  assert.equal(repaired.eventJournal.day, before.eventJournal.day + 1);
  assert.throws(() => repair(before.tick), { code: 'stale-tick' });
  const continued = run(repaired.tick);
  session.loadCheckpoint(saved);
  assert.equal(repair(before.tick).stateHash, repaired.stateHash);
  assert.equal(run(repaired.tick).stateHash, continued.stateHash);
});
