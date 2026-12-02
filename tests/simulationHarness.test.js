'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { createKernel } = require('../simulation/kernel');
const {
  balanceReport,
  runAcceptance,
  runClockStress,
  runSeededHostReport,
  writeSeededHostReport,
  buildSurvivalDayCommands,
  applySurvivalDays,
  SIM_ACCEPT_FILE,
  SURVIVAL_REASON,
  SURVIVAL_REASON_PASS,
} = require('../simulation/harness');

const ROOT = path.resolve(__dirname, '..');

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

test('survival day steps consume stock and age lives across many ticks', () => {
  const kernel = createKernel({ seed: 3 });
  kernel.apply([
    { type: 'create-entity', payload: {} },
    { type: 'define-resource', payload: { name: 'rations', unit: 'count' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'rations', amount: 20 } },
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'begin-life', payload: { id: 'e2', age: 0, lifespan: 40 } },
    { type: 'begin-life', payload: { id: 'e3', age: 0, lifespan: 40 } },
    { type: 'define-alert', payload: { name: 'shield', min: 0, max: 4, value: 1 } },
    { type: 'open-integrity', payload: { id: 'e1', max: 8 } },
    {
      type: 'arm-wave',
      payload: { name: 'probe', pressure: 2, alert: 'shield', targets: ['e1'] },
    },
  ]);
  const before = kernel.exportState();
  assert.strictEqual(before.inventories.e1.rations, 20);
  assert.strictEqual(before.lives.e2.age, 0);
  const first = buildSurvivalDayCommands(before, { stockId: 'e1' });
  assert.strictEqual(first.rationApplied, 2);
  assert.strictEqual(first.ages, 2);
  assert.strictEqual(first.strikes, 1);
  const stepped = applySurvivalDays(kernel, { stockId: 'e1', days: 5 });
  assert.strictEqual(stepped.consumed, 10);
  assert.strictEqual(stepped.aged, 10);
  assert.strictEqual(stepped.struck, 1);
  assert.strictEqual(stepped.shortages, 0);
  const end = kernel.exportState();
  assert.strictEqual(end.inventories.e1.rations, 10);
  assert.strictEqual(end.lives.e2.age, 5);
  assert.strictEqual(end.lives.e3.age, 5);
  assert.strictEqual(end.tick, 5);
  assert.strictEqual(end.defense.waves.w1.status, 'struck');
  assert.ok(end.defense.integrity.e1.value < 8);

  const again = createKernel({ seed: 3 });
  again.apply([
    { type: 'create-entity', payload: {} },
    { type: 'define-resource', payload: { name: 'rations', unit: 'count' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'rations', amount: 20 } },
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'begin-life', payload: { id: 'e2', age: 0, lifespan: 40 } },
    { type: 'begin-life', payload: { id: 'e3', age: 0, lifespan: 40 } },
    { type: 'define-alert', payload: { name: 'shield', min: 0, max: 4, value: 1 } },
    { type: 'open-integrity', payload: { id: 'e1', max: 8 } },
    {
      type: 'arm-wave',
      payload: { name: 'probe', pressure: 2, alert: 'shield', targets: ['e1'] },
    },
  ]);
  applySurvivalDays(again, { stockId: 'e1', days: 5 });
  assert.strictEqual(again.stateHash(), kernel.stateHash());
});

test('a short clock check consumes and ages but does not claim the survival gate', () => {
  const clock = runClockStress({ seeds: 2, residents: 3, ticks: 5 });
  assert.strictEqual(clock.crashed, false);
  assert.strictEqual(clock.stable, true);
  assert.strictEqual(clock.hashesDiffer, true);
  assert.strictEqual(clock.replayMatched, true);
  assert.strictEqual(clock.meets365DaySurvivalGate, false);
  assert.strictEqual(clock.reason, SURVIVAL_REASON);
  assert.strictEqual(clock.sample.living, 3);
  assert.strictEqual(clock.sample.tick, 5);
  assert.strictEqual(clock.sample.endingRations, 0);
  assert.strictEqual(clock.sample.wavesStruck, 1);
  assert.strictEqual(clock.runs[0].consumed, true);
  assert.strictEqual(clock.runs[0].aged, true);
  assert.strictEqual(clock.runs[0].struck, true);
  assert.ok(clock.runs[0].consumedAmount > 0);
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

test('a seeded host report writes the file the bunker bridge prefers', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sim-accept-'));
  try {
    const written = writeSeededHostReport({ seed: 1, outDir });
    assert.strictEqual(written.playable, false);
    assert.strictEqual(written.godotCallsNode, false);
    assert.strictEqual(written.meets365DaySurvivalGate, false);
    assert.strictEqual(written.fileName, SIM_ACCEPT_FILE);
    const onDisk = JSON.parse(fs.readFileSync(written.filePath, 'utf8'));
    assert.strictEqual(onDisk.meets365DaySurvivalGate, false);
    assert.strictEqual(onDisk.playable, false);
    assert.strictEqual(onDisk.godotCallsNode, false);
    assert.strictEqual(onDisk.stateHash, onDisk.replayHash);
    assert.strictEqual(onDisk.hud.chips['hud.chip.food'], 16);
    assert.strictEqual(onDisk.hud.chips['hud.chip.air'], 1);
    assert.strictEqual(onDisk.overlay.edges[0].broken, true);
    const printed = spawnSync(process.execPath, [
      path.join(ROOT, 'scripts', 'sim-accept.js'),
      '--seed',
      '1',
      '--write',
      '--out',
      outDir,
    ], { encoding: 'utf8' });
    assert.strictEqual(printed.status, 0, printed.stderr);
    const fromCli = JSON.parse(printed.stdout);
    assert.strictEqual(fromCli.stateHash, onDisk.stateHash);
    assert.strictEqual(fromCli.meets365DaySurvivalGate, false);
    assert.match(printed.stderr, /sim_accept_report\.json/);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('acceptance runs survival steps and reports the 365-day gate honestly', () => {
  const report = runAcceptance();
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.product, false);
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
  assert.strictEqual(report.clockStress.replayMatched, true);
  assert.strictEqual(report.clockStress.hashesDiffer, true);
  assert.strictEqual(report.clockStress.meets365DaySurvivalGate, true);
  assert.strictEqual(report.meets365DaySurvivalGate, true);
  assert.strictEqual(report.clockStress.reason, SURVIVAL_REASON_PASS);
  assert.strictEqual(report.clockStress.sample.living, 100);
  assert.strictEqual(report.clockStress.sample.tick, 365);
  assert.strictEqual(report.clockStress.sample.endingRations, 0);
  assert.strictEqual(report.clockStress.sample.wavesStruck, 1);
  assert.strictEqual(report.clockStress.runs[0].consumed, true);
  assert.strictEqual(report.clockStress.runs[0].aged, true);
  assert.strictEqual(report.clockStress.runs[0].struck, true);
  assert.ok(report.clockStress.durationMs >= 0);
  assert.ok(report.durationMs >= report.clockStress.durationMs);
});
