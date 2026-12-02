'use strict';

/**
 * CI bound: 72 and 168 extra hour-ticks, a few seeds. Not a multi-hour run.
 * A longer empty clock is `node scripts/soak-last100.js`.
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const time = require('../games/the-last-100/content/time.json');
const {
  SoakError,
  CI_EXTRA_TICKS,
  CI_UPPER_EXTRA_TICKS,
  CI_SEEDS,
  MAX_EXTRA_TICKS,
  soak,
} = require('../games/the-last-100/soak');

function assertStableRow(row, extraTicks) {
  assert.strictEqual(row.extraTicks, extraTicks);
  assert.strictEqual(row.tick, row.scenarioTick + extraTicks);
  assert.match(row.stateHash, /^[0-9a-f]{64}$/);
  assert.strictEqual(typeof row.supplyStocksSimulated, 'boolean');
  assert.strictEqual(row.extraClockMovedWorld, false);
  assert.strictEqual(row.residentLives, row.crewSize);
  assert.ok(row.crewSize >= 4);
  assert.ok(row.crewSize < 100);
  assert.ok(row.gold > 0);
  assert.strictEqual(row.repeats, 2);
  assert.strictEqual(row.saveLoadMatched, true);
  assert.ok(row.midTick > row.scenarioTick);
  assert.ok(row.midTick < row.tick);
}

test('three seeds stay stable for 72 extra ticks with a mid-run save', () => {
  assert.strictEqual(time.ticksPerDay, 24);
  assert.strictEqual(CI_EXTRA_TICKS, 72);
  assert.ok(CI_EXTRA_TICKS >= 72 && CI_EXTRA_TICKS <= 168);
  assert.ok(CI_EXTRA_TICKS % time.ticksPerDay === 0);
  assert.ok(CI_SEEDS.length >= 2 && CI_SEEDS.length <= 4);
  const report = soak({
    extraTicks: CI_EXTRA_TICKS,
    seeds: CI_SEEDS.slice(),
    saveLoad: true,
  });
  assert.strictEqual(report.ok, true);
  assert.strictEqual(report.threw, false);
  assert.strictEqual(report.results.length, CI_SEEDS.length);
  assert.strictEqual(report.limits.meetsAcceptanceGate, false);
  assert.strictEqual(report.limits.extraClockMovesSupplies, false);
  assert.strictEqual(report.limits.scenarioSupplyStocksSimulated, report.results[0].supplyStocksSimulated);
  assert.strictEqual(report.limits.needsAndHealthMoveOnAdvance, false);
  assert.strictEqual(report.limits.residentsAged, false);
  assert.strictEqual(report.limits.godot, false);
  assert.strictEqual(report.saveLoad, true);
  const hashes = [];
  const gold = report.results[0].gold;
  const crewSize = report.results[0].crewSize;
  for (let i = 0; i < report.results.length; i += 1) {
    const row = report.results[i];
    assertStableRow(row, 72);
    assert.strictEqual(row.seed, CI_SEEDS[i]);
    assert.strictEqual(row.gold, gold);
    assert.strictEqual(row.crewSize, crewSize);
    assert.strictEqual(row.supplyStocksSimulated, report.results[0].supplyStocksSimulated);
    if (report.results[0].supplies) {
      assert.deepStrictEqual(row.supplies, report.results[0].supplies);
    }
    hashes.push(row.stateHash);
  }
  assert.strictEqual(new Set(hashes).size, hashes.length);
});

test('one seed stays stable for the 168-tick upper CI bound', () => {
  assert.strictEqual(CI_UPPER_EXTRA_TICKS, 168);
  assert.ok(CI_UPPER_EXTRA_TICKS <= 168);
  assert.ok(CI_UPPER_EXTRA_TICKS % time.ticksPerDay === 0);
  const report = soak({
    extraTicks: CI_UPPER_EXTRA_TICKS,
    seeds: [CI_SEEDS[0]],
    saveLoad: true,
  });
  assert.strictEqual(report.results.length, 1);
  assertStableRow(report.results[0], 168);
  assert.strictEqual(report.limits.meetsAcceptanceGate, false);
  assert.strictEqual(report.limits.ranExtraHourTicks, 168);
  assert.notStrictEqual(report.limits.ranExtraHourTicks, report.limits.acceptanceDailyTicks);
});

test('the same seed repeats and a request outside the cap throws', () => {
  const once = soak({ extraTicks: 72, seeds: [1], saveLoad: true });
  const twice = soak({ extraTicks: 72, seeds: [1], saveLoad: true });
  assert.strictEqual(once.results[0].stateHash, twice.results[0].stateHash);
  assert.strictEqual(once.results[0].tick, twice.results[0].tick);
  assert.throws(() => soak({ extraTicks: 0, seeds: [1] }), (err) => {
    assert.ok(err instanceof SoakError);
    assert.strictEqual(err.code, 'invalid-options');
    return true;
  });
  assert.throws(() => soak({ extraTicks: MAX_EXTRA_TICKS + 1, seeds: [1] }), (err) => {
    assert.ok(err instanceof SoakError);
    assert.strictEqual(err.code, 'invalid-options');
    return true;
  });
  assert.throws(() => soak({ extraTicks: 72, seeds: [] }), (err) => {
    assert.ok(err instanceof SoakError);
    assert.strictEqual(err.code, 'invalid-options');
    return true;
  });
});

test('the cli prints a loggable json report for the bounded profile', () => {
  const script = path.join(__dirname, '..', 'scripts', 'soak-last100.js');
  const root = path.join(__dirname, '..');
  const run = spawnSync(process.execPath, [script, '--ticks', '72', '--seeds', '1,2'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.strictEqual(run.status, 0, run.stderr || run.stdout);
  const payload = JSON.parse(run.stdout);
  assert.strictEqual(payload.ok, true);
  assert.strictEqual(payload.threw, false);
  assert.strictEqual(payload.env.node, process.version);
  assert.strictEqual(typeof payload.env.platform, 'string');
  assert.strictEqual(payload.report.extraTicks, 72);
  assert.deepStrictEqual(payload.report.seeds, [1, 2]);
  assert.strictEqual(payload.report.results.length, 2);
  assert.notStrictEqual(payload.report.results[0].stateHash, payload.report.results[1].stateHash);
  assert.strictEqual(payload.report.limits.meetsAcceptanceGate, false);
  assert.strictEqual(payload.report.results[0].saveLoadMatched, true);
  const missing = spawnSync(process.execPath, [script, '--ticks'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  });
  assert.strictEqual(missing.status, 2);
});
