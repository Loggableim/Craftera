'use strict';

/**
 * Headless Slice A rules harness smoke path.
 * Not playable. Does not import the simulation kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const sliceA = require('../games/the-last-100/slice-a');
const { runSliceASmoke } = require('../games/the-last-100/harness');

const ROOT = path.resolve(__dirname, '..');
const HARNESS_DIR = path.join(ROOT, 'games', 'the-last-100', 'harness');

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

test('smoke path wires crew, tutorial, gold, hydroponics, labor, teaching, and infra', () => {
  const report = runSliceASmoke();
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.kernelStepsWorld, false);
  assert.strictEqual(report.scenarioId, 'the-last-100.slice-a');
  assert.strictEqual(Object.prototype.hasOwnProperty.call(report, 'world'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(report, 'tick'), false);

  assert.strictEqual(report.crew.templateId, 'crew.shape.mixed');
  assert.strictEqual(report.crew.size, 8);
  assert.strictEqual(report.crew.cost, 98);
  assert.ok(report.crew.remainingPoints >= 0);

  assert.strictEqual(report.progression.tutorialComplete, true);
  assert.strictEqual(report.progression.difficultyId, 'standard');
  assert.strictEqual(report.progression.startingPressure.applied, true);

  assert.strictEqual(report.gold.crafted, true);
  assert.strictEqual(report.gold.remaining, 60);

  assert.deepStrictEqual(report.construction.completedRoomIds, ['room.hydroponics']);

  assert.strictEqual(report.labor.locked, true);
  assert.ok(typeof report.labor.lockedResidentId === 'string');

  assert.strictEqual(report.teaching.toBand, 'competent');

  assert.strictEqual(report.infrastructure.downstreamDark, true);
  assert.strictEqual(report.infrastructure.pauseAcknowledged, true);

  assert.deepStrictEqual(report.steps.map((step) => step.id), [
    'founding-crew',
    'progression',
    'gold-craft',
    'construction',
    'labor',
    'teaching',
    'infrastructure',
  ]);
  assert.strictEqual(report.steps[2].crafted, true);
  assert.strictEqual(report.steps[3].completed, true);
  assert.strictEqual(report.steps[4].locked, true);
  assert.strictEqual(report.steps[5].fromBand, 'novice');
  assert.strictEqual(report.steps[6].pauseRequested, true);
  assert.strictEqual(report.steps[6].generatorLive, true);

  assert.strictEqual(report.hudSnapshot.chips['hud.chip.gold'], 60);
  assert.strictEqual(report.hudSnapshot.resources.gold, 60);
  assert.strictEqual(Object.hasOwn(report.hudSnapshot.chips, 'hud.chip.food'), false);
  assert.strictEqual(Object.hasOwn(report.hudSnapshot.chips, 'hud.chip.water'), false);
  assert.strictEqual(Object.hasOwn(report.hudSnapshot.chips, 'hud.chip.air'), false);
  assert.strictEqual(Object.hasOwn(report.hudSnapshot.chips, 'hud.chip.power'), false);
  assert.deepStrictEqual(report.hudSnapshot.alerts, [{
    text: 'room.ventilation power dark',
    severity: 'critical',
  }]);
});

test('out-of-scope features stay absent', () => {
  const report = runSliceASmoke();
  const descriptor = sliceA.loadSliceA();
  assert.deepStrictEqual(report.outOfScope, descriptor.outOfScope);
  for (const feature of ['trade', 'refugees', 'td-levels', 'speed-2x', 'speed-5x', 'leaderboard']) {
    assert.ok(report.outOfScope.includes(feature), feature);
  }
  assert.strictEqual(report.features.trade, false);
  assert.strictEqual(report.features.refugees, false);
  assert.strictEqual(report.features.tdLevels, false);
  assert.strictEqual(report.features.speed2x, false);
  assert.strictEqual(report.features.speed5x, false);
  assert.strictEqual(report.features.leaderboard, false);
});

test('harness sources stay free of kernel and host builtins', () => {
  const files = [];
  walk(HARNESS_DIR, (file) => {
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
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(HARNESS_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
