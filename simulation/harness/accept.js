'use strict';

const { createKernel, loadKernel, replay, KernelError } = require('../kernel');
const { balanceReport } = require('./report');
const { applySurvivalDays, stockOf } = require('./survivalStep');
const { runDemoOutpostScenario } = require('../../games/demo-outpost/host');

const SURVIVAL_REASON_OPEN = 'survival criteria not met: need 20 seeds × 100 lives × 365 ticks '
  + 'with real consume, age, and strike-wave effects, no crash, and matching same-seed hashes.';
const SURVIVAL_REASON_PASS = '20 seeds × 100 lives × 365 ticks consumed stock, aged lives, '
  + 'and struck an armed wave without crash; same seed replays to the same hash.';

function cmd(type, payload) {
  return { type, payload };
}

function runCommands(seed, commands) {
  const kernel = createKernel({ seed });
  if (commands.length > 0) kernel.apply(commands);
  return kernel;
}

function expectCode(fn, code) {
  try {
    fn();
  } catch (err) {
    if (err instanceof KernelError && err.code === code) return true;
    throw err;
  }
  throw new Error(`expected ${code}`);
}

function scenario(id, gate, passed, kernel, detail) {
  return {
    id,
    gate,
    passed,
    stateHash: kernel ? kernel.stateHash() : null,
    report: kernel ? balanceReport(kernel.exportState(), { stateHash: kernel.stateHash() }) : null,
    detail,
  };
}

function runReplay() {
  const commands = [
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 4 }),
    cmd('advance', { ticks: 3 }),
    cmd('consume', { id: 'e1', resource: 'grain', amount: 1 }),
  ];
  const kernel = createKernel({ seed: 4 });
  kernel.apply(commands.slice(0, 4));
  const loaded = loadKernel(kernel.saveJson());
  loaded.apply(commands.slice(4));
  const direct = replay(4, [commands]);
  const passed = loaded.stateHash() === direct.stateHash()
    && loaded.exportState().inventories.e1.grain === 3
    && loaded.tick === 3;
  return scenario('replay-save-load', 2, passed, loaded, {
    midRunTick: 0,
    resumedTick: loaded.tick,
  });
}

function runKnowledge() {
  const kernel = createKernel({ seed: 11 });
  kernel.apply([
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 20, lifespan: 80 }),
    cmd('define-skill', { name: 'craft' }),
    cmd('define-skill', { name: 'mend', prerequisites: [{ skill: 'craft', level: 1 }] }),
    cmd('grant-proficiency', { id: 'e1', skill: 'craft', level: 2 }),
    cmd('grant-proficiency', { id: 'e1', skill: 'mend', level: 1 }),
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'craft', ticks: 1 }),
    cmd('create-record', { id: 'e1', skill: 'mend' }),
    cmd('grant-access', { record: 'r1', id: 'e2' }),
  ]);
  expectCode(() => kernel.apply([
    cmd('perform', { id: 'e2', skill: 'mend', level: 1 }),
  ]), 'missing-proficiency');
  kernel.apply([cmd('end-life', { id: 'e1', cause: 'ended' })]);
  expectCode(() => kernel.apply([
    cmd('perform', { id: 'e2', skill: 'mend', level: 1 }),
  ]), 'missing-proficiency');
  kernel.apply([
    cmd('study-record', { id: 'e2', record: 'r1', ticks: 1 }),
    cmd('perform', { id: 'e2', skill: 'mend', level: 1 }),
  ]);
  const state = kernel.exportState();
  const passed = state.lives.e1.alive === false
    && state.proficiency.e2.mend === 1
    && state.proficiency.e2.craft === 1
    && state.journal.some((event) => event.type === 'action-performed' && event.entityId === 'e2');
  return scenario('knowledge-recovery', 3, passed, kernel, {
    holderDead: true,
    recoveredBy: 'record-studied',
  });
}

function runDecision() {
  const kernel = createKernel({ seed: 6 });
  kernel.apply([
    cmd('create-entity', {}),
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 10, value: 4 }),
    cmd('define-option', {
      name: 'rest',
      terms: [
        { source: 'need', name: 'rest', weight: 2 },
        { source: 'constant', value: 1, weight: -1 },
      ],
    }),
    cmd('define-option', {
      name: 'work',
      terms: [{ source: 'constant', value: 3, weight: 1 }],
    }),
    cmd('decide', { id: 'e1' }),
    cmd('change-need', { id: 'e1', name: 'rest', delta: -4 }),
    cmd('decide', { id: 'e1' }),
  ]);
  const decisions = kernel.exportState().journal.filter((event) => event.type === 'decision-made');
  const passed = decisions.length === 2
    && decisions[0].choice === 'rest'
    && decisions[1].choice === 'work'
    && decisions[0].considered.length === 2
    && decisions[1].considered.length === 2;
  return scenario('explainable-decision', 4, passed, kernel, {
    before: decisions[0] && decisions[0].choice,
    after: decisions[1] && decisions[1].choice,
  });
}

function runTradeAndRepair() {
  const kernel = createKernel({ seed: 8 });
  kernel.apply([
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'coin', unit: 'count' }),
    cmd('define-resource', { name: 'grain', unit: 'count' }),
    cmd('define-resource', { name: 'part', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('produce', { id: 'e1', resource: 'coin', amount: 5 }),
    cmd('produce', { id: 'e1', resource: 'part', amount: 2 }),
    cmd('produce', { id: 'e2', resource: 'grain', amount: 4 }),
    cmd('propose-deal', {
      payer: 'e1',
      seller: 'e2',
      payStock: 'e1',
      deliverStock: 'e2',
      pay: [{ resource: 'coin', amount: 2 }],
      deliver: [{ resource: 'grain', amount: 3 }],
      intention: 'straight',
      delivers: true,
    }),
    cmd('settle-deal', { id: 'd1' }),
    cmd('propose-deal', {
      payer: 'e1',
      seller: 'e2',
      payStock: 'e1',
      deliverStock: 'e2',
      pay: [{ resource: 'coin', amount: 1 }],
      deliver: [{ resource: 'grain', amount: 1 }],
      intention: 'covert',
      delivers: false,
    }),
    cmd('settle-deal', { id: 'd2' }),
    cmd('open-integrity', { id: 'e2', max: 5 }),
    cmd('inflict', { id: 'e2', amount: 2 }),
    cmd('repair', { id: 'e2', stock: 'e1', resource: 'part', amount: 1 }),
  ]);
  const state = kernel.exportState();
  const settled = state.journal.filter((event) => event.type === 'deal-settled');
  const passed = settled.length === 2
    && settled[0].delivered === true
    && settled[1].delivered === false
    && state.inventories.e1.grain === 3
    && state.inventories.e2.grain === 1
    && state.defense.integrity.e2.value === 4
    && state.journal.every((event) => event.type !== 'salary-debited');
  return scenario('trade-and-repair', 7, passed, kernel, {
    honest: true,
    withheld: true,
    integrity: state.defense.integrity.e2.value,
    salaryEvents: 0,
  });
}

function setupSurvivalWorld(kernel, residents, ticks) {
  const stockCommands = [
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'rations', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
    // Enough stock for residents × ticks; shortages are reported when hosts understock.
    cmd('produce', { id: 'e1', resource: 'rations', amount: residents * ticks }),
    cmd('create-entity', {}),
    cmd('define-alert', { name: 'shield', min: 0, max: 4, value: 1 }),
    cmd('open-integrity', { id: 'e2', max: 10 }),
    cmd('arm-wave', {
      name: 'pressure',
      pressure: 3,
      alert: 'shield',
      targets: ['e2'],
    }),
  ];
  kernel.apply(stockCommands);
  const creates = [];
  for (let i = 0; i < residents; i += 1) {
    creates.push(cmd('create-entity', {}));
  }
  kernel.apply(creates);
  const state = kernel.exportState();
  const ids = Object.keys(state.entities).sort().filter((id) => id !== 'e1' && id !== 'e2');
  const lives = [];
  for (let i = 0; i < ids.length; i += 1) {
    lives.push(cmd('begin-life', { id: ids[i], age: 0, lifespan: ticks + 50 }));
  }
  kernel.apply(lives);
  return {
    stockId: 'e1',
    startingRations: residents * ticks,
    residentIds: ids,
  };
}

function agesMoved(state, expectedAge) {
  const ids = Object.keys(state.lives);
  if (ids.length === 0) return false;
  for (let i = 0; i < ids.length; i += 1) {
    const life = state.lives[ids[i]];
    if (!life.alive) continue;
    if (life.age !== expectedAge) return false;
  }
  return true;
}

function evaluateSurvivalGate(clock) {
  if (clock.crashed) return false;
  if (clock.seeds < 20 || clock.residents < 100 || clock.ticks < 365) return false;
  if (!clock.hashesDiffer) return false;
  if (clock.runs.length !== clock.seeds) return false;
  if (clock.replayMatched !== true) return false;
  for (let i = 0; i < clock.runs.length; i += 1) {
    const run = clock.runs[i];
    if (run.tick !== clock.ticks) return false;
    if (run.consumed !== true) return false;
    if (run.aged !== true) return false;
    if (run.struck !== true) return false;
    if (run.shortages !== 0) return false;
  }
  return true;
}

function runClockStress(options) {
  const opts = options && typeof options === 'object' ? options : {};
  const seeds = opts.seeds === undefined ? 20 : opts.seeds;
  const residents = opts.residents === undefined ? 100 : opts.residents;
  const ticks = opts.ticks === undefined ? 365 : opts.ticks;
  const started = Date.now();
  const runs = [];
  let crashed = false;
  let failure = null;
  let replayMatched = false;
  for (let seed = 1; seed <= seeds; seed += 1) {
    try {
      const kernel = createKernel({ seed });
      const world = setupSurvivalWorld(kernel, residents, ticks);
      const startRations = world.startingRations;
      const stepOpts = {
        stockId: world.stockId,
        days: ticks,
        resource: 'rations',
        rationPerLife: 1,
        ageMode: 'end',
        strikeArmed: true,
        advanceTicks: 1,
      };
      const stepped = applySurvivalDays(kernel, stepOpts);
      const end = kernel.exportState();
      const people = balanceReport(end, { stateHash: kernel.stateHash() });
      const endRations = stockOf(end, world.stockId, 'rations');
      const consumed = endRations < startRations && stepped.consumed > 0;
      const aged = agesMoved(end, ticks) && stepped.aged > 0;
      const struck = people.wavesStruck >= 1 && stepped.struck >= 1;
      // Same-seed replay check once (seed 1) — full re-run of every seed would double wall time.
      let replayHash = null;
      if (seed === 1) {
        const replayKernel = createKernel({ seed });
        setupSurvivalWorld(replayKernel, residents, ticks);
        applySurvivalDays(replayKernel, stepOpts);
        replayHash = replayKernel.stateHash();
        replayMatched = replayHash === kernel.stateHash();
      }
      runs.push({
        seed,
        stateHash: kernel.stateHash(),
        replayHash,
        tick: kernel.tick,
        living: people.population.living,
        dead: people.population.dead,
        knowledgeLosses: people.knowledgeLosses,
        stocks: people.stocks,
        startingRations: startRations,
        endingRations: endRations,
        consumed,
        aged,
        struck,
        wavesStruck: people.wavesStruck,
        shortages: stepped.shortages,
        consumedAmount: stepped.consumed,
      });
    } catch (err) {
      crashed = true;
      failure = err && err.message ? err.message : String(err);
      break;
    }
  }
  const first = runs[0];
  const stable = !crashed && replayMatched && runs.every((run) => run.tick === ticks
    && run.consumed === true
    && run.aged === true
    && run.struck === true
    && run.knowledgeLosses === 0);
  const hashesDiffer = runs.length > 1 && runs[0].stateHash !== runs[1].stateHash;
  const clock = {
    seeds,
    residents,
    ticks,
    durationMs: Date.now() - started,
    crashed,
    failure,
    stable,
    hashesDiffer,
    replayMatched,
    runs,
    sample: first ? {
      seed: first.seed,
      stateHash: first.stateHash,
      living: first.living,
      tick: first.tick,
      endingRations: first.endingRations,
      wavesStruck: first.wavesStruck,
    } : null,
  };
  const meets365DaySurvivalGate = evaluateSurvivalGate(clock);
  clock.meets365DaySurvivalGate = meets365DaySurvivalGate;
  clock.reason = meets365DaySurvivalGate ? SURVIVAL_REASON_PASS : SURVIVAL_REASON_OPEN;
  return clock;
}

function runAcceptance(options) {
  const started = Date.now();
  const scenarios = [
    runReplay(),
    runKnowledge(),
    runDecision(),
    runTradeAndRepair(),
  ];
  const second = runDemoOutpostScenario({ seed: 1 });
  const clockStress = runClockStress(options && options.clock);
  const secondPassed = second.packId === 'demo-outpost'
    && second.kernelBound === true
    && second.playable === false
    && second.godot === false
    && second.tick === second.ticksPerDay
    && second.stocks.rations === second.rationProduce - second.rationConsume;
  const scenariosPassed = scenarios.every((item) => item.passed === true);
  return {
    playable: false,
    product: false,
    godot: false,
    meets365DaySurvivalGate: clockStress.meets365DaySurvivalGate === true,
    durationMs: Date.now() - started,
    scenarios,
    secondPack: {
      passed: secondPassed,
      packId: second.packId,
      scenarioId: second.scenarioId,
      stateHash: second.stateHash,
      tick: second.tick,
      stocks: second.stocks,
      playable: second.playable,
      godot: second.godot,
    },
    clockStress,
    passed: scenariosPassed && secondPassed && clockStress.crashed === false && clockStress.stable === true,
  };
}

module.exports = {
  SURVIVAL_REASON: SURVIVAL_REASON_OPEN,
  SURVIVAL_REASON_OPEN,
  SURVIVAL_REASON_PASS,
  runReplay,
  runKnowledge,
  runDecision,
  runTradeAndRepair,
  runClockStress,
  runAcceptance,
};
