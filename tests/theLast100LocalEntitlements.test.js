'use strict';

/**
 * PG-14 / SIM-13: local entitlement persistence and sidecar restore.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  createLocalEntitlements,
  EntitlementError,
} = require('../platform/entitlements/localEntitlements');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar');

test('local entitlements persist unlocks and the selected speed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-entitlements-'));
  try {
    const store = createLocalEntitlements({ dir });
    assert.deepStrictEqual(store.read(), {
      format: 1, selected: 1, unlocked2x: false, unlocked5x: false,
    });
    store.unlock2x();
    store.select(2);
    let reloaded = createLocalEntitlements({ dir });
    assert.strictEqual(reloaded.read().selected, 2);
    assert.strictEqual(reloaded.read().unlocked2x, true);
    assert.strictEqual(reloaded.read().unlocked5x, false);

    reloaded.unlock5x();
    reloaded.select(5);
    reloaded = createLocalEntitlements({ dir });
    assert.strictEqual(reloaded.read().selected, 5);
    assert.strictEqual(reloaded.read().unlocked2x, true);
    assert.strictEqual(reloaded.read().unlocked5x, true);

    assert.throws(
      () => reloaded.select(3),
      (err) => err instanceof EntitlementError && err.code === 'invalid-entitlements',
    );
    reloaded.clear();
    assert.strictEqual(reloaded.read().selected, 1);
    assert.strictEqual(reloaded.read().unlocked5x, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sidecar restores persisted speed across sessions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-sidecar-entitlements-'));
  try {
    const first = createSidecarSession({
      seed: 7,
      writeLiveEvent: false,
      entitlementsDir: dir,
      persistEntitlements: true,
      entitlements: { selected: 5, unlocked5x: true },
    });
    assert.strictEqual(first.snapshot().speed.selected, 5);
    assert.strictEqual(first.snapshot().speed.persisted, true);
    first.command({ type: 'speed-select', payload: { speed: 2 } });
    assert.strictEqual(first.snapshot().speed.selected, 2);

    const second = createSidecarSession({
      seed: 7,
      writeLiveEvent: false,
      entitlementsDir: dir,
      persistEntitlements: true,
    });
    assert.strictEqual(second.snapshot().speed.selected, 2);
    assert.strictEqual(second.snapshot().speed.unlocked5x, true);
    assert.strictEqual(second.snapshot().speed.unlocked2x, true);

    // External local unlock/restore path (future store writes here).
    const store = createLocalEntitlements({ dir });
    store.select(5);
    const restored = second.command({ type: 'speed-restore' }).command.detail;
    assert.strictEqual(restored.restored, true);
    assert.strictEqual(restored.selected, 5);
    assert.strictEqual(second.snapshot().speed.selected, 5);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('non-persistent sessions do not write the entitlement file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-sidecar-nopersist-'));
  try {
    const session = createSidecarSession({
      seed: 7,
      writeLiveEvent: false,
      entitlementsDir: dir,
      entitlements: { selected: 5, unlocked5x: true },
    });
    assert.strictEqual(session.snapshot().speed.persisted, false);
    assert.strictEqual(fs.existsSync(path.join(dir, 'entitlements.json')), false);
    const detail = session.command({ type: 'speed-restore' }).command.detail;
    assert.strictEqual(detail.restored, false);
    assert.strictEqual(detail.reason, 'not-persistent');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
