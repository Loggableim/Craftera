'use strict';

/**
 * PG-06: end-to-end sidecar gameflow smoke.
 * Covers baseline -> day cycle -> trade -> refugee/saboteur -> sabotage ->
 * defense raid -> reward -> repair -> save/load -> continue.
 */

const test = require('node:test');
const assert = require('node:assert');

const { runGameflowSmoke } = require('../games/the-last-100/host/smoke/gameflowSmoke');

test('gameflow smoke covers trade, refugees, sabotage, defense, save/load, and day cycle', () => {
  const report = runGameflowSmoke({ seed: 7, slot: `test-gameflow-${process.pid}` });
  assert.strictEqual(report.ok, true);
  assert.strictEqual(report.playableScope, 'desktop-sidecar');
  assert.strictEqual(report.completeGame, false);

  const names = report.steps.map((step) => step.name);
  for (const required of [
    'baseline',
    'day-cycle',
    'trade',
    'refugee-saboteur',
    'sabotage',
    'raid',
    'repair',
    'save-load',
    'continue-after-load',
  ]) {
    assert.ok(names.indexOf(required) !== -1, `missing step ${required}`);
  }

  const day = report.steps.find((step) => step.name === 'day-cycle');
  assert.ok(day.foodConsumed > 0);
  assert.ok(day.waterConsumed > 0);
  assert.ok(day.aged > 0);

  const trade = report.steps.find((step) => step.name === 'trade');
  assert.strictEqual(trade.appliedToKernel, true);
  assert.ok(trade.askingGold > 0);
  assert.strictEqual(trade.betrayed, !trade.delivered);

  const sabotage = report.steps.find((step) => step.name === 'sabotage');
  assert.strictEqual(sabotage.integrity.value, 88);

  const raid = report.steps.find((step) => step.name === 'raid');
  assert.ok(raid.integrity.value < 88);

  const repair = report.steps.find((step) => step.name === 'repair');
  assert.strictEqual(repair.applied, 2);
  assert.ok(repair.integrity.value > raid.integrity.value);

  const saved = report.steps.find((step) => step.name === 'save-load');
  assert.ok(saved.stateHash);
  assert.strictEqual(report.finalTick, saved.tick + 1);
});
