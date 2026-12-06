'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');

function sessionFor(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-gen-identity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return createSidecarSession({ seed: 11, checkpointPath: path.join(dir, 'save.json'), writeLiveEvent: false });
}
function prepareRepair(session) {
  session.command({ type: 'run-generator', expectedTick: session.snapshot().tick });
  // Explicit fixture reward to obtain repair parts; this is not a played run.
  session.command({ type: 'minigame-reward', minigameId: 'minigame.scavenge', score: 80 });
}
for (const type of ['run-generator', 'repair-generator']) {
  test(`${type} rejects a previous bunker identity before every effect`, (t) => {
    const s = sessionFor(t);
    if (type === 'repair-generator') prepareRepair(s);
    const old = s.snapshot();
    const stale = { type, expectedTick: old.tick, expectedBunkerId: old.bunkerId };
    s.command({ type: 'reset' });
    if (type === 'repair-generator') prepareRepair(s);
    const before = s.snapshot();
    assert.notEqual(before.bunkerId, old.bunkerId);
    assert.equal(before.tick, old.tick);
    assert.deepEqual(before.materials, old.materials);
    assert.deepEqual(before.generator, old.generator);
    assert.throws(() => s.command(stale), { code: 'generator-bunker-mismatch' });
    const after = s.snapshot();
    assert.equal(after.stateHash, before.stateHash);
    assert.equal(after.tick, before.tick);
    assert.equal(after.commandCount, before.commandCount);
    assert.deepEqual(after.materials, before.materials);
    assert.deepEqual(after.generator, before.generator);
    const valid = s.command({ ...stale, expectedBunkerId: before.bunkerId });
    assert.equal(valid.command.detail.appliedToKernel, true);
    assert.notEqual(valid.stateHash, before.stateHash);
    if (type === 'run-generator') {
      assert.equal(valid.tick, before.tick + 1);
      assert.equal(valid.materials.power, before.materials.power + 1);
      assert.equal(valid.generator.condition, before.generator.condition - 1);
    } else {
      assert.equal(valid.tick, before.tick + 4);
      assert.equal(valid.materials['spare-parts'], before.materials['spare-parts'] - before.generator.repairCost);
      assert.equal(valid.generator.condition, 4);
    }
  });
}
test('legacy generator commands without bunker identity remain supported', (t) => {
  const s = sessionFor(t);
  const run = s.command({ type:'run-generator', expectedTick:s.snapshot().tick });
  assert.equal(run.command.detail.appliedToKernel, true);
  s.command({ type:'minigame-reward', minigameId:'minigame.scavenge', score:80 });
  const repair = s.command({ type:'repair-generator', expectedTick:s.snapshot().tick });
  assert.equal(repair.command.detail.appliedToKernel, true);
});
