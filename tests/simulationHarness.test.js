'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { createKernel } = require('../simulation/kernel');
const {
  balanceReport,
  runAcceptance,
  runClockStress,
  runSeededHostReport,
  SURVIVAL_REASON,
} = require('../simulation/harness');

test('a balance report counts lives, stock, and knowledge loss', () => {
  const kernel = createKernel({ seed: 2 });
  kernel.apply([
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'begin-life', payload: { id: 'e1', age: 10, lifespan: 40 } },
    { type: 'begin-life', payload: { id: 'e2', age: 10, lifespan: 40 } },
    { type: 'end-life', payload: { id: 'e2', cause: 'ended' } },
    { type: 'define-resource', payload: { name: 'grain', unit: 'count' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'grain', amount: 6 } },
    { type: 'define-skill', payload: { name: 'craft' } },
    { type: 'grant-proficiency', payload: { id: 'e1', skill: 'craft', level: 1 } },
    { type: 'forget-proficiency', payload: { id: 'e1', skill: 'craft' } },
  ]);
  const report = balanceReport(kernel.exportState(), { stateHash: kernel.stateHash() });
  assert.strictEqual(report.population.living, 1);
  assert.strictEqual(report.population.dead, 1);
  assert.strictEqual(report.stocks.grain, 6);
  assert.strictEqual(report.knowledgeLosses, 1);
  assert.strictEqual(report.salaryEvents, 0);
  assert.strictEqual(report.stateHash, kernel.stateHash());
});

test('a short clock check stays alive and does not claim the survival gate', () => {
  const clock = runClockStress({ seeds: 2, residents: 3, ticks: 5 });
  assert.strictEqual(clock.crashed, false);
  assert.strictEqual(clock.stable, true);
  assert.strictEqual(clock.hashesDiffer, true);
  assert.strictEqual(clock.meets365DaySurvivalGate, false);
  assert.strictEqual(clock.reason, SURVIVAL_REASON);
  assert.strictEqual(clock.sample.living, 3);
  assert.strictEqual(clock.sample.tick, 5);
});

test('a seeded host report is the HUD and overlay dictionary', () => {
  const report = runSeededHostReport({ seed: 1 });
  const again = runSeededHostReport({ seed: 1 });
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godotCallsNode, false);
  assert.strictEqual(report.meets365DaySurvivalGate, false);
  assert.strictEqual(report.seed, 1);
  assert.strictEqual(report.stateHash, report.replayHash);
  assert.strictEqual(report.stateHash, again.stateHash);
  assert.strictEqual(report.hud.chips['hud.chip.food'], 16);
  assert.strictEqual(report.hud.chips['hud.chip.water'], 16);
  assert.strictEqual(report.hud.chips['hud.chip.power'], 72);
  assert.strictEqual(report.hud.chips['hud.chip.air'], 1);
  assert.strictEqual(report.hud.chips['hud.chip.gold'], 60);
  assert.strictEqual(report.hud.resources.oxygen, 1);
  assert.strictEqual(report.hud.alerts[0].severity, 'critical');
  assert.deepStrictEqual(report.overlay.edges, [
    { from: 'e1', to: 'e2', network: 'power', broken: true },
  ]);
});

test('acceptance runs the kernel scenarios and leaves the 365-day gate open', () => {
  const report = runAcceptance();
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.product, false);
  assert.strictEqual(report.meets365DaySurvivalGate, false);
  assert.strictEqual(report.passed, true);
  assert.deepStrictEqual(report.scenarios.map((item) => item.id), [
    'replay-save-load',
    'knowledge-recovery',
    'explainable-decision',
    'trade-and-repair',
  ]);
  for (let i = 0; i < report.scenarios.length; i += 1) {
    assert.strictEqual(report.scenarios[i].passed, true, report.scenarios[i].id);
    assert.strictEqual(report.scenarios[i].report.salaryEvents, 0);
  }
  assert.strictEqual(report.scenarios[0].report.stocks.grain, 3);
  assert.strictEqual(report.scenarios[1].report.population.dead, 1);
  assert.strictEqual(report.scenarios[1].report.studies, 1);
  assert.strictEqual(report.scenarios[2].report.decisions, 2);
  assert.strictEqual(report.scenarios[3].report.dealsSettled, 2);
  assert.strictEqual(report.scenarios[3].report.repairs, 1);
  assert.strictEqual(report.secondPack.passed, true);
  assert.strictEqual(report.secondPack.packId, 'demo-outpost');
  assert.strictEqual(report.secondPack.playable, false);
  assert.strictEqual(report.secondPack.godot, false);
  assert.strictEqual(report.secondPack.tick, 48);
  assert.strictEqual(report.secondPack.stocks.rations, 3);
  assert.strictEqual(report.clockStress.seeds, 20);
  assert.strictEqual(report.clockStress.residents, 100);
  assert.strictEqual(report.clockStress.ticks, 365);
  assert.strictEqual(report.clockStress.crashed, false);
  assert.strictEqual(report.clockStress.stable, true);
  assert.strictEqual(report.clockStress.meets365DaySurvivalGate, false);
  assert.strictEqual(report.clockStress.sample.living, 100);
  assert.ok(report.clockStress.durationMs >= 0);
  assert.ok(report.durationMs >= report.clockStress.durationMs);
});
