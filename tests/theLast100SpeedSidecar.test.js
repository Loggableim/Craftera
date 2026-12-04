'use strict';

/**
 * PG-14 / SIM-13: speed entitlements in the desktop sidecar.
 * 1x free, 2x/5x gated, 5x includes 2x, speed changes wall-clock pacing only.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');

const {
  createSidecarSession,
  SidecarSessionError,
  savePathFor,
} = require('../games/the-last-100/host/sidecar');

function runSequence(session) {
  session.command({ type: 'trade-offer' });
  session.command({ type: 'trade-accept' });
  session.command({ type: 'refugee-arrive' });
  session.command({ type: 'refugee-decide', payload: { decision: 'deny' } });
  session.command({ type: 'resume' });
  session.command({ type: 'advance', payload: { ticks: 1 } });
  session.command({ type: 'defense-raid', payload: { pressure: 20 } });
  return session.snapshot();
}

test('1x is free; 2x and 5x are rejected without entitlements', () => {
  const session = createSidecarSession({ seed: 7, writeLiveEvent: false });
  const snap = session.snapshot();
  assert.strictEqual(snap.speed.selected, 1);
  assert.strictEqual(snap.speed.wallClockFactor, 1);
  assert.strictEqual(snap.speed.unlocked2x, false);
  assert.strictEqual(snap.speed.unlocked5x, false);
  assert.strictEqual(snap.speed.storeIntegrated, false);

  assert.throws(
    () => session.command({ type: 'speed-select', payload: { speed: 2 } }),
    (err) => err instanceof SidecarSessionError && err.code === 'speed-locked',
  );
  assert.throws(
    () => session.command({ type: 'speed-select', payload: { speed: 5 } }),
    (err) => err instanceof SidecarSessionError && err.code === 'speed-locked',
  );
  assert.throws(
    () => session.command({ type: 'speed-select', payload: { speed: 3 } }),
    (err) => err instanceof SidecarSessionError && err.code === 'unknown-speed',
  );
});

test('5x unlock includes 2x and selection does not change the kernel hash', () => {
  const session = createSidecarSession({
    seed: 7,
    writeLiveEvent: false,
    entitlements: { selected: 1, unlocked5x: true },
  });
  const before = session.snapshot();
  assert.strictEqual(before.speed.unlocked5x, true);
  assert.strictEqual(before.speed.unlocked2x, true);
  const hashBefore = before.stateHash;

  const selected5 = session.command({ type: 'speed-select', payload: { speed: 5 } });
  assert.strictEqual(selected5.speed.selected, 5);
  assert.strictEqual(selected5.speed.wallClockFactor, 5);
  assert.strictEqual(selected5.stateHash, hashBefore);

  const selected2 = session.command({ type: 'speed-select', payload: { speed: 2 } });
  assert.strictEqual(selected2.speed.selected, 2);
  assert.strictEqual(selected2.stateHash, hashBefore);

  const selected1 = session.command({ type: 'speed-select', payload: { speed: 1 } });
  assert.strictEqual(selected1.speed.selected, 1);
  assert.strictEqual(selected1.stateHash, hashBefore);
});

test('same commands at 1x and 5x produce the same simulation hash', () => {
  const slow = createSidecarSession({ seed: 7, writeLiveEvent: false });
  const fast = createSidecarSession({
    seed: 7,
    writeLiveEvent: false,
    entitlements: { selected: 5, unlocked5x: true },
  });
  assert.strictEqual(fast.snapshot().speed.selected, 5);
  const slowFinal = runSequence(slow);
  const fastFinal = runSequence(fast);
  assert.strictEqual(slowFinal.tick, fastFinal.tick);
  assert.strictEqual(slowFinal.stateHash, fastFinal.stateHash);
  assert.strictEqual(slowFinal.council.defense.integrity.value, fastFinal.council.defense.integrity.value);
});

test('save and load preserve the selected speed entitlement', () => {
  const slot = `pg14-${process.pid}`;
  const file = savePathFor(slot);
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    const session = createSidecarSession({
      seed: 7,
      writeLiveEvent: false,
      entitlements: { selected: 5, unlocked5x: true },
    });
    const saved = session.command({ type: 'save', payload: { slot } }).command.detail;
    assert.strictEqual(saved.saved, true);
    session.command({ type: 'speed-select', payload: { speed: 1 } });
    assert.strictEqual(session.snapshot().speed.selected, 1);
    const loaded = session.command({ type: 'load', payload: { slot } }).command.detail;
    assert.strictEqual(loaded.loaded, true);
    assert.strictEqual(session.snapshot().speed.selected, 5);
    assert.strictEqual(session.snapshot().speed.unlocked5x, true);
  } finally {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch (_err) {
      // ignore cleanup errors
    }
  }
});
