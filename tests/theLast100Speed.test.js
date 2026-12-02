'use strict';

/**
 * The Last 100 speed entitlements.
 * Wall-clock flags only. No store. No kernel. No sim mutation.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const time = require('../games/the-last-100/content/time.json');
const {
  ERROR_CODES,
  SPEEDS,
  PRICES,
  ENTITLEMENT_KEYS,
  SpeedError,
  createSpeedRules,
} = require('../games/the-last-100/rules/speed');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'speed');
const MODULE_JS = path.join(RULES_DIR, 'index.js');

function walk(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full, visit);
    } else {
      visit(full);
    }
  }
}

function rules() {
  return createSpeedRules(time);
}

test('1x is free; 2x and 5x are priced entitlement flags with no store', () => {
  const speed = rules();
  assert.deepStrictEqual(SPEEDS.slice(), [1, 2, 5]);
  assert.strictEqual(speed.speed1xAlwaysFree, true);
  assert.strictEqual(speed.storeIntegrated, false);
  assert.strictEqual(speed.mutatesSimulation, false);
  assert.strictEqual(speed.artificialDelayToForcePurchase, false);
  assert.strictEqual(speed.fiveIncludesTwo, true);
  assert.strictEqual(speed.paidSpeedsNotInSliceA, true);
  assert.strictEqual(speed.affects, 'wall-clock-pacing-only');
  assert.strictEqual(PRICES[2].eur, 0.99);
  assert.strictEqual(PRICES[5].eur, 3.99);
  assert.strictEqual(PRICES[5].includes2x, true);
  assert.strictEqual(speed.prices[2].eur, 0.99);
  assert.throws(
    () => speed.buyInStore(),
    (error) => error instanceof SpeedError && error.code === ERROR_CODES.STORE_FORBIDDEN,
  );

  const fresh = speed.createEntitlements();
  assert.strictEqual(fresh.selected, 1);
  assert.strictEqual(fresh.unlocked2x, false);
  assert.strictEqual(fresh.unlocked5x, false);
  assert.strictEqual(speed.isUnlocked(fresh, 1), true);
  assert.strictEqual(speed.isUnlocked(fresh, 2), false);
  assert.strictEqual(speed.isUnlocked(fresh, 5), false);
});

test('unlock flags and selectSpeed reject locked 2x/5x; 5x includes 2x', () => {
  const speed = rules();
  let state = speed.createEntitlements();
  assert.throws(
    () => speed.selectSpeed(state, 2),
    (error) => error instanceof SpeedError && error.code === ERROR_CODES.SPEED_LOCKED,
  );
  assert.throws(
    () => speed.selectSpeed(state, 5),
    (error) => error instanceof SpeedError && error.code === ERROR_CODES.SPEED_LOCKED,
  );

  state = speed.unlock2x(state);
  state = speed.selectSpeed(state, 2);
  assert.strictEqual(state.selected, 2);
  assert.throws(
    () => speed.selectSpeed(state, 5),
    (error) => error instanceof SpeedError && error.code === ERROR_CODES.SPEED_LOCKED,
  );

  state = speed.unlock5x(speed.createEntitlements());
  assert.strictEqual(state.unlocked5x, true);
  assert.strictEqual(state.unlocked2x, true);
  assert.strictEqual(speed.selectSpeed(state, 2).selected, 2);
  assert.strictEqual(speed.selectSpeed(state, 5).selected, 5);
  assert.strictEqual(speed.selectSpeed(state, 1).selected, 1);
  assert.throws(
    () => speed.selectSpeed(state, 3),
    (error) => error instanceof SpeedError && error.code === ERROR_CODES.UNKNOWN_SPEED,
  );
});

test('wallClockFactor is pacing only; selectSpeed cannot see sim state', () => {
  const speed = rules();
  assert.strictEqual(speed.wallClockFactor(1), 1);
  assert.strictEqual(speed.wallClockFactor(2), 2);
  assert.strictEqual(speed.wallClockFactor(5), 5);
  const unlocked = speed.unlock5x(speed.createEntitlements());
  const selected = speed.selectSpeed(unlocked, 5);
  assert.strictEqual(speed.wallClockFactor(selected), 5);

  assert.strictEqual(speed.selectSpeed.length, 2);
  assert.deepStrictEqual(Object.keys(selected).sort(), ENTITLEMENT_KEYS.slice().sort());
  assert.strictEqual(Object.prototype.hasOwnProperty.call(selected, 'world'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(selected, 'tick'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(selected, 'hash'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(selected, 'rng'), false);

  const source = fs.readFileSync(MODULE_JS, 'utf8');
  assert.match(source, /function selectSpeed\(state, speed\)/);
  assert.doesNotMatch(source, /selectSpeed\([^)]*world/);
  assert.doesNotMatch(source, /selectSpeed\([^)]*hash/);
  assert.doesNotMatch(source, /selectSpeed\([^)]*tick/);
});

test('speed sources stay free of kernel, store, and host builtins', () => {
  const files = [];
  walk(RULES_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 1);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('godot'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    assert.strictEqual(source.includes('setTimeout'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto', 'https']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
