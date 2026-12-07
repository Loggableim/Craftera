'use strict';

/**
 * Host minigame rewards, plus optional scoring stubs.
 * Stocks change only when the host applies a plan. Survival score does not.
 * Not a playable UI. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const resources = require('../games/the-last-100/content/resources.json');
const recipes = require('../games/the-last-100/content/recipes.json');
const infraTable = require('../games/the-last-100/content/infrastructure.json');
const { createScoreRules } = require('../games/the-last-100/rules/score');
const { createGoldRules } = require('../games/the-last-100/rules/gold');
const { createInfrastructureRules } = require('../games/the-last-100/rules/infrastructure');
const { createMaintenanceRules } = require('../games/the-last-100/rules/maintenance');
const {
  MinigameHostError,
  SCORE_INPUT_KEYS,
  SCAVENGE_TABLE,
  RAID_TABLE,
  PIPE_PATCH_TABLE,
  POWER_BALANCE_TABLE,
  RUIN_CRAWL_TABLE,
  CACHE_CRACK_TABLE,
  scoreInputsFromRun,
  applyMinigameResult,
} = require('../games/the-last-100/host/minigames');
const {
  ERROR_CODES: RULE_ERRORS,
  MinigameRulesError,
  createMinigameRules,
} = require('../games/the-last-100/rules/minigames');
const {
  ERROR_CODES: GAME_ERRORS,
  MinigameError,
  createGame,
  applyInput,
  finish,
} = require('../games/the-last-100/minigames');

const ROOT = path.resolve(__dirname, '..');
const HOST_DIR = path.join(ROOT, 'games', 'the-last-100', 'host', 'minigames');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'minigames');
const GAMES_DIR = path.join(ROOT, 'games', 'the-last-100', 'minigames');
const GODOT_DIR = path.join(GAMES_DIR, 'godot');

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

function expectCode(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof MinigameHostError);
    assert.strictEqual(err.code, code);
    return true;
  });
}

function survivalRun(extra) {
  return {
    ticksSurvived: 48,
    seed: 7,
    schemaVersion: 3,
    ...extra,
  };
}

test('scavenge score credits stocks and stays unplayable', () => {
  assert.strictEqual(SCAVENGE_TABLE.id, 'minigame.scavenge');
  assert.strictEqual(SCAVENGE_TABLE.playable, false);
  assert.strictEqual(SCAVENGE_TABLE.leaderboardSafe, true);

  const low = applyMinigameResult({
    ledger: { gold: 80 },
    resources: { metal: 1 },
    result: { minigameId: 'minigame.scavenge', score: 10 },
  });
  assert.strictEqual(low.playable, false);
  assert.strictEqual(low.godot, false);
  assert.strictEqual(low.product, false);
  assert.strictEqual(low.leaderboardSafe, true);
  assert.deepStrictEqual(low.rewards, { 'spare-parts': 1 });
  assert.strictEqual(low.resources['spare-parts'], 1);
  assert.strictEqual(low.resources.metal, 1);
  assert.strictEqual(low.ledger.gold, 80);

  const high = applyMinigameResult({
    ledger: { gold: 80 },
    resources: {},
    result: { minigameId: 'minigame.scavenge', score: 90 },
  });
  assert.strictEqual(high.rewards.gold, 5);
  assert.strictEqual(high.ledger.gold, 85);
  assert.strictEqual(high.resources['spare-parts'], 4);
  assert.strictEqual(high.resources.metal, 3);
  assert.strictEqual(high.resources.food, 2);
});

test('raid score credits spare-parts and ammunition', () => {
  assert.strictEqual(RAID_TABLE.id, 'minigame.raid');
  assert.strictEqual(RAID_TABLE.playable, false);
  assert.strictEqual(RAID_TABLE.leaderboardSafe, true);

  const none = applyMinigameResult({
    ledger: { gold: 10 },
    resources: {},
    result: { minigameId: 'minigame.raid', score: 10 },
  });
  assert.deepStrictEqual(none.rewards, {});
  assert.strictEqual(none.ledger.gold, 10);

  const mid = applyMinigameResult({
    ledger: { gold: 10 },
    resources: {},
    result: { minigameId: 'minigame.raid', score: 60 },
  });
  assert.deepStrictEqual(mid.rewards, { 'spare-parts': 1, ammunition: 1 });
  assert.strictEqual(mid.resources['spare-parts'], 1);
  assert.strictEqual(mid.resources.ammunition, 1);

  const top = applyMinigameResult({
    ledger: { gold: 10 },
    resources: { 'spare-parts': 2 },
    result: { minigameId: 'minigame.raid', score: 95 },
  });
  assert.deepStrictEqual(top.rewards, { 'spare-parts': 2, ammunition: 2 });
  assert.strictEqual(top.resources['spare-parts'], 4);
  assert.strictEqual(top.resources.ammunition, 2);
});

test('pipe / power / ruin / cache host tables credit stocks', () => {
  assert.strictEqual(PIPE_PATCH_TABLE.id, 'minigame.pipe-patch');
  assert.strictEqual(POWER_BALANCE_TABLE.id, 'minigame.power-balance');
  assert.strictEqual(RUIN_CRAWL_TABLE.id, 'minigame.ruin-crawl');
  assert.strictEqual(CACHE_CRACK_TABLE.id, 'minigame.cache-crack');

  const pipeFail = applyMinigameResult({
    ledger: { gold: 0 },
    resources: {},
    result: { minigameId: 'minigame.pipe-patch', score: 0 },
  });
  assert.deepStrictEqual(pipeFail.rewards, {});

  const pipeOk = applyMinigameResult({
    ledger: { gold: 0 },
    resources: {},
    result: { minigameId: 'minigame.pipe-patch', score: 85 },
  });
  assert.deepStrictEqual(pipeOk.rewards, { 'spare-parts': 1, metal: 1 });

  const pipePerfect = applyMinigameResult({
    ledger: { gold: 0 },
    resources: {},
    result: { minigameId: 'minigame.pipe-patch', score: 100 },
  });
  assert.deepStrictEqual(pipePerfect.rewards, { 'spare-parts': 2, metal: 1 });

  const powerLow = applyMinigameResult({
    ledger: { gold: 0 },
    resources: {},
    result: { minigameId: 'minigame.power-balance', score: 2 },
  });
  assert.deepStrictEqual(powerLow.rewards, {});

  const powerMid = applyMinigameResult({
    ledger: { gold: 0 },
    resources: {},
    result: { minigameId: 'minigame.power-balance', score: 5 },
  });
  assert.deepStrictEqual(powerMid.rewards, { fuel: 1 });

  const powerTop = applyMinigameResult({
    ledger: { gold: 0 },
    resources: { fuel: 1 },
    result: { minigameId: 'minigame.power-balance', score: 8 },
  });
  assert.deepStrictEqual(powerTop.rewards, { fuel: 2 });
  assert.strictEqual(powerTop.resources.fuel, 3);

  const ruinMid = applyMinigameResult({
    ledger: { gold: 0 },
    resources: {},
    result: { minigameId: 'minigame.ruin-crawl', score: 60 },
  });
  assert.deepStrictEqual(ruinMid.rewards, {
    'construction-material': 1,
    metal: 1,
    wood: 1,
  });

  const cacheTop = applyMinigameResult({
    ledger: { gold: 3 },
    resources: {},
    result: { minigameId: 'minigame.cache-crack', score: 90 },
  });
  assert.strictEqual(cacheTop.rewards.gold, 1);
  assert.strictEqual(cacheTop.ledger.gold, 4);
  assert.strictEqual(cacheTop.rewards['spare-parts'], 2);
  assert.strictEqual(cacheTop.rewards.electronics, 2);
  assert.strictEqual(cacheTop.rewards['construction-material'], 1);

  expectCode(() => applyMinigameResult({
    result: { minigameId: 'minigame.power-balance', score: 9 },
  }), 'invalid-score');
});

test('leaderboard-safe rewards are excluded from scoreFromRun inputs', () => {
  const score = createScoreRules();
  const run = survivalRun({
    minigameScore: 90,
    rewards: { gold: 5, metal: 3 },
    ledger: { gold: 85 },
  });
  const applied = applyMinigameResult({
    ledger: { gold: 80 },
    resources: {},
    result: { minigameId: 'minigame.scavenge', score: 90 },
    run,
  });

  assert.deepStrictEqual(Object.keys(applied.scoreInputs).sort(), [
    'schemaVersion',
    'seed',
    'ticksSurvived',
  ]);
  assert.strictEqual(Object.hasOwn(applied.scoreInputs, 'minigameScore'), false);
  assert.strictEqual(Object.hasOwn(applied.scoreInputs, 'rewards'), false);
  assert.strictEqual(Object.hasOwn(applied.scoreInputs, 'ledger'), false);
  assert.deepStrictEqual(SCORE_INPUT_KEYS.slice(), [
    'schemaVersion',
    'seed',
    'ticksSurvived',
    'dayLengthTicks',
  ]);

  const stripped = scoreInputsFromRun(run);
  const baseline = score.scoreFromRun(survivalRun());
  const fromAdapter = score.scoreFromRun(applied.scoreInputs);
  assert.strictEqual(fromAdapter.digest, baseline.digest);
  assert.strictEqual(fromAdapter.rankingKey, baseline.rankingKey);
  assert.strictEqual(score.scoreFromRun(stripped).digest, baseline.digest);
  assert.notStrictEqual(applied.ledger.gold, 80);
});

test('unknown games and bad scores fail; sources stay off the kernel', () => {
  expectCode(() => applyMinigameResult({
    result: { minigameId: 'minigame.unknown', score: 10 },
  }), 'unknown-minigame');
  expectCode(() => applyMinigameResult({
    result: { minigameId: 'minigame.scavenge', score: 101 },
  }), 'invalid-score');
  expectCode(() => applyMinigameResult({
    result: { minigameId: 'minigame.scavenge', score: -1 },
  }), 'invalid-score');

  const files = [];
  walk(HOST_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 1);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
  }
  const status = fs.readFileSync(path.join(HOST_DIR, 'STATUS.md'), 'utf8');
  assert.match(status, /Not a playable UI/i);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});

function expectGame(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof MinigameError);
    assert.strictEqual(err.code, code);
    return true;
  });
}

function expectRules(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof MinigameRulesError);
    assert.strictEqual(err.code, code);
    return true;
  });
}

function laneBoard(kind) {
  const spawns = [];
  for (let step = 0; step < 8; step += 1) spawns.push({ step, lane: 0, kind });
  return spawns;
}

function playLanes(kind, count, type) {
  let state = createGame('scavenge-sweep', 5, { spawns: laneBoard(kind) });
  for (let step = 0; step < count; step += 1) {
    state = applyInput(state, { type, lane: 0, step });
  }
  return { state, result: finish(state) };
}

test('mini-games are optional offline bonuses and stay out of Slice A', () => {
  const mini = createMinigameRules();
  assert.strictEqual(mini.notInSliceA, true);
  assert.strictEqual(mini.includedInSliceA, false);
  assert.strictEqual(mini.optional, true);
  assert.strictEqual(mini.optionalSlice, true);
  assert.strictEqual(mini.mandatoryForSurvival, false);
  assert.strictEqual(mini.appliedToKernel, false);
  assert.strictEqual(mini.playable, false);
  assert.strictEqual(mini.leaderboardPolicy, 'offline-bonus-only');
  assert.deepStrictEqual(mini.gameIds, [
    'scavenge-sweep',
    'pipe-patch',
    'power-balance',
    'ruin-crawl',
    'cache-crack',
    'raid-hold',
    'convoy-run',
  ]);
  expectRules(
    () => createMinigameRules({ includedInSliceA: true }),
    RULE_ERRORS.SLICE_A_FORBIDDEN,
  );
  expectRules(
    () => createMinigameRules({ mandatoryForSurvival: true }),
    RULE_ERRORS.MANDATORY_FORBIDDEN,
  );
  expectGame(() => createGame('chess', 1), GAME_ERRORS.UNKNOWN_GAME);
  expectGame(() => createGame('scavenge-sweep', ''), GAME_ERRORS.INVALID_SEED);
});

test('scavenge sweep scores lanes into a scrap and food table', () => {
  const opened = createGame('scavenge-sweep', 11);
  assert.deepStrictEqual(opened.board, createGame('scavenge-sweep', 11).board);
  assert.notDeepStrictEqual(opened.board, createGame('scavenge-sweep', 12).board);
  assert.strictEqual(opened.step, 0);

  const topA = playLanes('spare-parts', 8, 'sweep');
  const topB = playLanes('spare-parts', 8, 'sweep');
  assert.deepStrictEqual(topA.result, topB.result);
  assert.strictEqual(topA.result.score, 100);
  assert.strictEqual(topA.result.scoreScale, 'points-0-100');
  assert.strictEqual(topA.result.leaderboardSafe, false);
  assert.strictEqual(topA.result.playable, false);
  assert.strictEqual(topA.result.mandatoryForSurvival, false);
  assert.strictEqual(topA.result.appliedToKernel, false);
  assert.match(topA.result.rationale, /Offline bonus only/);
  assert.deepStrictEqual(topA.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 2, label: 'scrap' },
    { kind: 'resource', resource: 'food', amount: 2, label: 'food' },
  ]);

  const dragged = playLanes('spare-parts', 8, 'drag');
  assert.strictEqual(dragged.result.score, topA.result.score);
  assert.deepStrictEqual(dragged.result.rewards, topA.result.rewards);
  assert.notStrictEqual(dragged.result.transcriptDigest, topA.result.transcriptDigest);

  const mid = playLanes('spare-parts', 4, 'sweep');
  assert.strictEqual(mid.result.score, 60);
  assert.deepStrictEqual(mid.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 1, label: 'scrap' },
    { kind: 'resource', resource: 'food', amount: 1, label: 'food' },
  ]);

  const low = playLanes('food', 2, 'sweep');
  assert.strictEqual(low.result.score, 20);
  assert.deepStrictEqual(low.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 1, label: 'scrap' },
  ]);

  const none = finish(createGame('scavenge-sweep', 5, { spawns: laneBoard('food') }));
  assert.strictEqual(none.score, 0);
  assert.deepStrictEqual(none.rewards, []);

  let hazard = createGame('scavenge-sweep', 5, {
    spawns: [
      { step: 0, lane: 0, kind: 'hazard' },
      { step: 1, lane: 1, kind: 'spare-parts' },
      { step: 2, lane: 0, kind: 'food' },
      { step: 3, lane: 0, kind: 'food' },
      { step: 4, lane: 0, kind: 'food' },
      { step: 5, lane: 0, kind: 'food' },
      { step: 6, lane: 0, kind: 'food' },
      { step: 7, lane: 0, kind: 'food' },
    ],
  });
  const start = hazard;
  hazard = applyInput(hazard, { type: 'sweep', lane: 0, step: 0 });
  hazard = applyInput(hazard, { type: 'sweep', lane: 1, step: 1 });
  assert.strictEqual(start.step, 0);
  assert.strictEqual(finish(hazard).score, 10);
  assert.deepStrictEqual(finish(hazard).rewards, []);

  let skipped = createGame('scavenge-sweep', 5, { spawns: laneBoard('spare-parts') });
  skipped = applyInput(skipped, { type: 'pass', step: 0 });
  assert.strictEqual(finish(skipped).score, 0);

  const spent = topA.state;
  expectGame(
    () => applyInput(spent, { type: 'sweep', lane: 0, step: 8 }),
    GAME_ERRORS.TIME_EXPIRED,
  );
  expectGame(
    () => applyInput(createGame('scavenge-sweep', 5, { spawns: laneBoard('food') }), {
      type: 'sweep',
      lane: 0,
      step: 1,
    }),
    GAME_ERRORS.STEP_OUT_OF_ORDER,
  );
  expectGame(
    () => applyInput(createGame('scavenge-sweep', 5, { spawns: laneBoard('food') }), {
      type: 'sweep',
      lane: 0,
      step: 0,
      speed: 2,
    }),
    GAME_ERRORS.INVALID_INPUT,
  );

  const plan = createMinigameRules().planHostRewards(topA.result);
  assert.strictEqual(plan.appliedToKernel, false);
  assert.strictEqual(plan.leaderboardSafe, false);
  assert.strictEqual(plan.excludeFromLeaderboardScore, true);
  assert.strictEqual(plan.rankedUse, 'do-not-submit');
  assert.deepStrictEqual(plan.calls.map((call) => call.api), [
    'host-resource-grant',
    'host-resource-grant',
  ]);
  assert.strictEqual(plan.calls.some((call) => call.api === 'gold.credit'), false);
  expectCode(() => applyMinigameResult({
    result: { minigameId: 'scavenge-sweep', score: topA.result.score },
  }), 'unknown-minigame');
});

test('pipe patch success reduces damage tags only through host calls', () => {
  const mini = createMinigameRules();
  const first = mini.createGame('pipe-patch', 4, {
    assetId: 'eq.pump',
    edgeId: 'cable.gen-vent',
  });
  assert.deepStrictEqual(first.board, mini.createGame('pipe-patch', 4, {
    assetId: 'eq.pump',
    edgeId: 'cable.gen-vent',
  }).board);

  let state = first;
  for (let i = 0; i < state.board.links.length; i += 1) {
    const link = state.board.links[i];
    state = mini.applyInput(state, { type: 'connect', from: link.to, to: link.from });
  }
  assert.strictEqual(first.attempts, 0);
  const perfect = mini.finish(state);
  assert.deepStrictEqual(mini.finish(state), perfect);
  assert.strictEqual(perfect.success, true);
  assert.strictEqual(perfect.perfect, true);
  assert.strictEqual(perfect.score, 100);
  assert.strictEqual(perfect.leaderboardSafe, false);
  assert.strictEqual(perfect.appliedToKernel, false);
  assert.match(perfect.rationale, /Offline bonus only/);
  assert.strictEqual(perfect.rewards[0].tag, 'wear.damaged');
  assert.strictEqual(perfect.rewards[0].reduction, 25);
  assert.strictEqual(perfect.rewards[0].assetId, 'eq.pump');
  assert.strictEqual(perfect.rewards[0].edgeId, 'cable.gen-vent');
  assert.strictEqual(perfect.rewards[1].tag, 'infrastructure-fault');
  assert.strictEqual(perfect.rewards[1].edgeId, null);

  const plan = mini.planHostRewards(perfect);
  const repairs = plan.calls.filter((call) => call.api === 'maintenance.repair');
  const edgeCall = plan.calls.find((call) => call.api === 'infrastructure.repairEdge');
  assert.strictEqual(repairs.length, 2);
  assert.strictEqual(edgeCall.edgeId, 'cable.gen-vent');
  assert.match(edgeCall.when, /still broken/);

  const maintenance = createMaintenanceRules();
  let bay = maintenance.registerAsset(maintenance.createBay(), {
    id: 'eq.pump',
    kind: 'equipment',
    edgeId: 'cable.gen-vent',
  });
  bay = maintenance.damage(bay, { assetId: 'eq.pump', amount: 50 });
  bay = maintenance.repair(bay, { assetId: repairs[0].assetId, amount: repairs[0].amount });
  assert.strictEqual(maintenance.inspect(bay, 'eq.pump').wear, 25);
  assert.strictEqual(maintenance.inspect(bay, 'eq.pump').bandId, 'worn');
  assert.strictEqual(bay.events[0].appliedToKernel, false);

  const infra = createInfrastructureRules(infraTable);
  let graph = infra.createGraph();
  graph = infra.addNode(graph, { id: 'room.generator', provides: ['power'] });
  graph = infra.addNode(graph, { id: 'room.ventilation', needs: ['power'], provides: ['air'] });
  graph = infra.addEdge(graph, {
    id: 'cable.gen-vent',
    from: 'room.generator',
    to: 'room.ventilation',
    network: 'power',
  });
  graph = infra.breakEdge(graph, 'cable.gen-vent');
  graph = infra.repairEdge(graph, edgeCall.edgeId);
  assert.strictEqual(graph.events[0].type, 'edge-repaired');
  assert.strictEqual(graph.events[0].edgeId, 'cable.gen-vent');

  let flawed = mini.createGame('pipe-patch', 4, {
    assetId: 'eq.pump',
    edgeId: 'cable.gen-vent',
  });
  const decoy = flawed.board.decoys[0];
  flawed = mini.applyInput(flawed, { type: 'connect', from: decoy.from, to: decoy.to });
  for (let i = 0; i < flawed.board.links.length; i += 1) {
    const link = flawed.board.links[i];
    flawed = mini.applyInput(flawed, { type: 'connect', from: link.from, to: link.to });
  }
  const patched = mini.finish(flawed);
  assert.strictEqual(patched.success, true);
  assert.strictEqual(patched.perfect, false);
  assert.strictEqual(patched.score, 85);
  assert.strictEqual(patched.rewards.length, 1);
  assert.strictEqual(patched.rewards[0].tag, 'wear.damaged');

  let missed = mini.createGame('pipe-patch', 4);
  const miss = missed.board.decoys[0];
  missed = mini.applyInput(missed, { type: 'connect', from: miss.from, to: miss.to });
  const failed = mini.finish(missed);
  assert.strictEqual(failed.score, 0);
  assert.deepStrictEqual(failed.rewards, []);
  assert.deepStrictEqual(mini.planHostRewards(failed).calls, []);

  const held = missed;
  expectGame(
    () => mini.applyInput(held, { type: 'connect', from: miss.from, to: miss.to }),
    GAME_ERRORS.DUPLICATE_LINK,
  );
  assert.strictEqual(held.attempts, 1);
  expectGame(
    () => mini.applyInput(held, { type: 'connect', from: 'nope', to: 'inlet' }),
    GAME_ERRORS.UNKNOWN_NODE,
  );

  const links = [
    { from: 'inlet', to: 'n0' },
    { from: 'n0', to: 'n1' },
    { from: 'n1', to: 'n2' },
    { from: 'n2', to: 'outlet' },
  ];
  const wrongs = [
    { from: 'n0', to: 'n2' },
    { from: 'n0', to: 'outlet' },
    { from: 'n1', to: 'inlet' },
    { from: 'n1', to: 'outlet' },
    { from: 'n2', to: 'inlet' },
    { from: 'inlet', to: 'outlet' },
  ];
  let rushed = mini.createGame('pipe-patch', 1, { links });
  for (let i = 0; i < wrongs.length; i += 1) {
    rushed = mini.applyInput(rushed, { type: 'connect', from: wrongs[i].from, to: wrongs[i].to });
  }
  expectGame(
    () => mini.applyInput(rushed, { type: 'connect', from: 'n2', to: 'n0' }),
    GAME_ERRORS.TIME_EXPIRED,
  );
  assert.strictEqual(mini.finish(rushed).score, 0);
});

test('power balance scores green steps into fuel and keeps rewards off the kernel', () => {
  function hold(drifts) {
    let state = createGame('power-balance', 3, { drifts });
    for (let step = 0; step < 8; step += 1) {
      state = applyInput(state, { type: 'nudge', direction: 0 });
    }
    return finish(state);
  }

  const calm = hold([0, 0, 0, 0, 0, 0, 0, 0]);
  const calmAgain = hold([0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepStrictEqual(calm, calmAgain);
  assert.strictEqual(calm.score, 8);
  assert.strictEqual(calm.scoreScale, 'green-steps-0-8');
  assert.strictEqual(calm.leaderboardSafe, false);
  assert.strictEqual(calm.mandatoryForSurvival, false);
  assert.match(calm.rationale, /Offline bonus only/);
  assert.deepStrictEqual(calm.rewards, [
    { kind: 'resource', resource: 'fuel', amount: 2, label: 'generator-fuel' },
  ]);

  const partial = hold([0, 0, 0, 0, 20, 20, 20, 20]);
  assert.strictEqual(partial.score, 4);
  assert.strictEqual(partial.rewards[0].amount, 1);

  const rough = hold([0, 0, 0, 20, 20, 20, 20, 20]);
  assert.strictEqual(rough.score, 3);
  assert.deepStrictEqual(rough.rewards, []);

  let shoved = createGame('power-balance', 3, { drifts: [0, 0, 0, 0, 0, 0, 0, 0] });
  for (let step = 0; step < 8; step += 1) {
    shoved = applyInput(shoved, { type: 'nudge', direction: 1 });
  }
  assert.strictEqual(finish(shoved).score, 1);

  const seeded = createGame('power-balance', 9);
  assert.deepStrictEqual(seeded.board, createGame('power-balance', 9).board);
  expectGame(
    () => applyInput(seeded, { type: 'nudge', direction: 0, wallClockFactor: 5 }),
    GAME_ERRORS.INVALID_INPUT,
  );

  const plan = createMinigameRules().planHostRewards(calm);
  assert.strictEqual(plan.calls[0].api, 'host-resource-grant');
  assert.strictEqual(plan.calls[0].resource, 'fuel');
  assert.strictEqual(plan.calls[0].amount, 2);
  assert.strictEqual(plan.excludeFromLeaderboardScore, true);
  assert.strictEqual(plan.appliedToKernel, false);
});

test('ruin crawl scores site enters into construction loot and stays off the kernel', () => {
  function siteBoard(kind) {
    const sites = [];
    for (let site = 0; site < 6; site += 1) sites.push({ site, kind });
    return sites;
  }

  function playSites(kind, enterCount) {
    let state = createGame('ruin-crawl', 5, { sites: siteBoard(kind) });
    for (let step = 0; step < 6; step += 1) {
      const type = step < enterCount ? 'enter' : 'skip';
      state = applyInput(state, { type, site: step, step });
    }
    return { state, result: finish(state) };
  }

  const opened = createGame('ruin-crawl', 11);
  assert.deepStrictEqual(opened.board, createGame('ruin-crawl', 11).board);
  assert.notDeepStrictEqual(opened.board, createGame('ruin-crawl', 12).board);
  assert.strictEqual(opened.timeLimit, 6);
  assert.strictEqual(opened.board.sites.length, 6);

  const topA = playSites('construction-material', 6);
  const topB = playSites('construction-material', 6);
  assert.deepStrictEqual(topA.result, topB.result);
  assert.strictEqual(topA.result.score, 100);
  assert.strictEqual(topA.result.scoreScale, 'points-0-100');
  assert.strictEqual(topA.result.leaderboardSafe, false);
  assert.strictEqual(topA.result.appliedToKernel, false);
  assert.strictEqual(topA.result.playable, false);
  assert.match(topA.result.rationale, /Offline bonus only/);
  assert.deepStrictEqual(topA.result.rewards, [
    { kind: 'resource', resource: 'construction-material', amount: 2, label: 'construction-material' },
    { kind: 'resource', resource: 'metal', amount: 1, label: 'metal' },
    { kind: 'resource', resource: 'wood', amount: 1, label: 'wood' },
    { kind: 'resource', resource: 'medicine', amount: 1, label: 'medicine' },
  ]);
  assert.strictEqual(topA.result.rewards.some((row) => row.resource === 'gold'), false);

  const mid = playSites('metal', 3);
  assert.strictEqual(mid.result.score, 60);
  assert.deepStrictEqual(mid.result.rewards, [
    { kind: 'resource', resource: 'construction-material', amount: 1, label: 'construction-material' },
    { kind: 'resource', resource: 'metal', amount: 1, label: 'metal' },
    { kind: 'resource', resource: 'wood', amount: 1, label: 'wood' },
  ]);

  const low = playSites('wood', 2);
  assert.strictEqual(low.result.score, 30);
  assert.deepStrictEqual(low.result.rewards, [
    { kind: 'resource', resource: 'construction-material', amount: 1, label: 'construction-material' },
  ]);

  const none = finish(createGame('ruin-crawl', 5, { sites: siteBoard('metal') }));
  assert.strictEqual(none.score, 0);
  assert.deepStrictEqual(none.rewards, []);

  let hazard = createGame('ruin-crawl', 5, {
    sites: [
      { site: 0, kind: 'hazard' },
      { site: 1, kind: 'metal' },
      { site: 2, kind: 'empty' },
      { site: 3, kind: 'empty' },
      { site: 4, kind: 'empty' },
      { site: 5, kind: 'empty' },
    ],
  });
  hazard = applyInput(hazard, { type: 'enter', site: 0, step: 0 });
  hazard = applyInput(hazard, { type: 'enter', site: 1, step: 1 });
  hazard = applyInput(hazard, { type: 'pass', site: 2, step: 2 });
  assert.strictEqual(finish(hazard).score, 5);

  const spent = topA.state;
  expectGame(
    () => applyInput(spent, { type: 'enter', site: 0, step: 6 }),
    GAME_ERRORS.TIME_EXPIRED,
  );
  expectGame(
    () => applyInput(createGame('ruin-crawl', 5, { sites: siteBoard('metal') }), {
      type: 'enter',
      site: 0,
      step: 1,
    }),
    GAME_ERRORS.STEP_OUT_OF_ORDER,
  );
  expectGame(
    () => applyInput(createGame('ruin-crawl', 5, { sites: siteBoard('metal') }), {
      type: 'enter',
      site: 0,
      step: 0,
      salary: 1,
    }),
    GAME_ERRORS.INVALID_INPUT,
  );

  const plan = createMinigameRules().planHostRewards(topA.result);
  assert.strictEqual(plan.appliedToKernel, false);
  assert.strictEqual(plan.excludeFromLeaderboardScore, true);
  assert.deepStrictEqual(
    plan.calls.filter((call) => call.api === 'host-resource-grant').map((call) => call.api),
    [
      'host-resource-grant',
      'host-resource-grant',
      'host-resource-grant',
      'host-resource-grant',
    ],
  );
  assert.strictEqual(plan.calls.some((call) => call.api === 'gold.credit'), false);
});

test('cache crack scores dial matches into parts and optional gold find', () => {
  function playCode(code, values) {
    let state = createGame('cache-crack', 7, { code });
    for (let step = 0; step < values.length; step += 1) {
      state = applyInput(state, {
        type: 'set',
        dial: step,
        value: values[step],
        step,
      });
    }
    return { state, result: finish(state) };
  }

  const opened = createGame('cache-crack', 11);
  assert.deepStrictEqual(opened.board, createGame('cache-crack', 11).board);
  assert.notDeepStrictEqual(opened.board, createGame('cache-crack', 12).board);
  assert.strictEqual(opened.board.code.length, 5);
  assert.strictEqual(opened.timeLimit, 5);

  const perfect = playCode([0, 1, 2, 3, 0], [0, 1, 2, 3, 0]);
  assert.strictEqual(perfect.result.score, 100);
  assert.strictEqual(perfect.result.scoreScale, 'points-0-100');
  assert.strictEqual(perfect.result.appliedToKernel, false);
  assert.strictEqual(perfect.result.leaderboardSafe, false);
  assert.match(perfect.result.rationale, /Offline bonus only/);
  assert.deepStrictEqual(perfect.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 2, label: 'spare-parts' },
    { kind: 'resource', resource: 'electronics', amount: 2, label: 'electronics' },
    { kind: 'resource', resource: 'construction-material', amount: 1, label: 'construction-material' },
    { kind: 'resource', resource: 'gold', amount: 1, label: 'gold-find' },
  ]);

  const mid = playCode([0, 0, 0, 0, 0], [0, 0, 1, 1, 1]);
  assert.strictEqual(mid.result.score, 40);
  assert.deepStrictEqual(mid.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 1, label: 'spare-parts' },
    { kind: 'resource', resource: 'electronics', amount: 1, label: 'electronics' },
  ]);

  const low = playCode([1, 1, 1, 1, 1], [1, 0, 0, 0, 0]);
  assert.strictEqual(low.result.score, 20);
  assert.deepStrictEqual(low.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 1, label: 'spare-parts' },
  ]);

  const miss = playCode([2, 2, 2, 2, 2], [0, 1, 3, 0, 1]);
  assert.strictEqual(miss.result.score, 0);
  assert.deepStrictEqual(miss.result.rewards, []);

  let early = createGame('cache-crack', 7, { code: [0, 1, 2, 3, 0] });
  early = applyInput(early, { type: 'set', dial: 0, value: 0, step: 0 });
  early = applyInput(early, { type: 'set', dial: 1, value: 1, step: 1 });
  early = applyInput(early, { type: 'confirm' });
  const confirmed = finish(early);
  assert.strictEqual(confirmed.score, 40);
  assert.strictEqual(confirmed.confirmed, true);

  expectGame(
    () => finish(createGame('cache-crack', 7, { code: [0, 1, 2, 3, 0] })),
    GAME_ERRORS.INVALID_STATE,
  );
  expectGame(
    () => applyInput(createGame('cache-crack', 7, { code: [0, 1, 2, 3, 0] }), {
      type: 'set',
      dial: 0,
      value: 0,
      step: 0,
      iap: 'gold.pack',
    }),
    GAME_ERRORS.INVALID_INPUT,
  );
  expectGame(
    () => applyInput(perfect.state, { type: 'set', dial: 0, value: 0, step: 5 }),
    GAME_ERRORS.TIME_EXPIRED,
  );

  const plan = createMinigameRules().planHostRewards(perfect.result);
  assert.strictEqual(plan.appliedToKernel, false);
  assert.strictEqual(plan.excludeFromLeaderboardScore, true);
  assert.deepStrictEqual(plan.calls.map((call) => call.api), [
    'host-resource-grant',
    'host-resource-grant',
    'host-resource-grant',
    'gold.credit',
  ]);
  assert.strictEqual(plan.calls[3].amount, 1);
  assert.match(plan.calls[3].note, /Do not pay salaries/);
});

test('raid hold scores wave choices into ammunition and spare-parts and stays off the kernel', () => {
  function waveBoard(pressure) {
    const waves = [];
    for (let wave = 0; wave < 5; wave += 1) waves.push({ wave, pressure });
    return waves;
  }

  function playWaves(pressure, choice) {
    let state = createGame('raid-hold', 5, { waves: waveBoard(pressure) });
    for (let step = 0; step < 5; step += 1) {
      state = applyInput(state, { type: choice, wave: step, step });
    }
    return { state, result: finish(state) };
  }

  const opened = createGame('raid-hold', 11);
  assert.deepStrictEqual(opened.board, createGame('raid-hold', 11).board);
  assert.notDeepStrictEqual(opened.board, createGame('raid-hold', 12).board);
  assert.strictEqual(opened.timeLimit, 5);
  assert.strictEqual(opened.board.waves.length, 5);

  const topA = playWaves(3, 'place_turret');
  const topB = playWaves(3, 'place_turret');
  assert.deepStrictEqual(topA.result, topB.result);
  assert.strictEqual(topA.result.score, 100);
  assert.strictEqual(topA.result.scoreScale, 'points-0-100');
  assert.strictEqual(topA.result.leaderboardSafe, false);
  assert.strictEqual(topA.result.appliedToKernel, false);
  assert.strictEqual(topA.result.playable, false);
  assert.match(topA.result.rationale, /Offline bonus only/);
  assert.deepStrictEqual(topA.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 2, label: 'spare-parts' },
    { kind: 'resource', resource: 'ammunition', amount: 2, label: 'ammunition' },
  ]);
  assert.strictEqual(topA.result.rewards.some((row) => row.resource === 'gold'), false);

  const mid = playWaves(2, 'reinforce');
  assert.strictEqual(mid.result.score, 100);
  assert.deepStrictEqual(mid.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 2, label: 'spare-parts' },
    { kind: 'resource', resource: 'ammunition', amount: 2, label: 'ammunition' },
  ]);

  const conserve = playWaves(1, 'hold_fire');
  assert.strictEqual(conserve.result.score, 100);

  const breach = playWaves(3, 'hold_fire');
  assert.strictEqual(breach.result.score, 0);
  assert.deepStrictEqual(breach.result.rewards, []);
  assert.strictEqual(breach.state.resolutions.every((row) => row.outcome === 'breach'), true);

  const mixed = playWaves(2, 'place_turret');
  assert.strictEqual(mixed.result.score, 80);
  assert.deepStrictEqual(mixed.result.rewards, [
    { kind: 'resource', resource: 'spare-parts', amount: 2, label: 'spare-parts' },
    { kind: 'resource', resource: 'ammunition', amount: 2, label: 'ammunition' },
  ]);

  expectGame(
    () => finish(createGame('raid-hold', 5, { waves: waveBoard(1) })),
    GAME_ERRORS.INVALID_STATE,
  );

  expectGame(
    () => applyInput(createGame('raid-hold', 5, { waves: waveBoard(1) }), {
      type: 'place_turret',
      wave: 0,
      step: 0,
      iap: 'gold.pack',
    }),
    GAME_ERRORS.INVALID_INPUT,
  );
  expectGame(
    () => applyInput(createGame('raid-hold', 5, { waves: waveBoard(1) }), {
      type: 'sweep',
      wave: 0,
      step: 0,
    }),
    GAME_ERRORS.INVALID_INPUT,
  );
  expectGame(
    () => applyInput(topA.state, { type: 'place_turret', wave: 0, step: 5 }),
    GAME_ERRORS.TIME_EXPIRED,
  );
  expectGame(
    () => applyInput(createGame('raid-hold', 5, { waves: waveBoard(1) }), {
      type: 'place_turret',
      wave: 1,
      step: 0,
    }),
    GAME_ERRORS.INVALID_INPUT,
  );

  const plan = createMinigameRules().planHostRewards(topA.result);
  assert.strictEqual(plan.appliedToKernel, false);
  assert.strictEqual(plan.excludeFromLeaderboardScore, true);
  assert.deepStrictEqual(plan.calls.map((call) => call.api), [
    'host-resource-grant',
    'host-resource-grant',
  ]);
  assert.strictEqual(plan.calls[0].resource, 'spare-parts');
  assert.strictEqual(plan.calls[1].resource, 'ammunition');
});

test('host applies a gold find with gold.credit and rejects salaries', () => {
  const mini = createMinigameRules();
  const plan = mini.planHostRewards({
    gameId: 'scavenge-sweep',
    score: 1,
    leaderboardSafe: false,
    rationale: 'One-time gold find on the same stock.',
    deterministic: true,
    rewards: [{ kind: 'resource', resource: 'gold', amount: 2 }],
  });
  assert.strictEqual(plan.calls.length, 1);
  assert.strictEqual(plan.calls[0].api, 'gold.credit');
  assert.strictEqual(plan.calls[0].amount, 2);
  assert.match(plan.calls[0].note, /Do not pay salaries/);

  const gold = createGoldRules({ resources, recipes });
  const ledger = gold.credit(gold.createLedger(), plan.calls[0].amount);
  assert.strictEqual(ledger.gold, 82);
  assert.strictEqual(ledger.events[0].type, 'gold-credited');
  assert.strictEqual(ledger.events[0].amount, 2);

  expectRules(() => mini.planHostRewards({
    gameId: 'scavenge-sweep',
    score: 1,
    leaderboardSafe: false,
    rationale: 'wages are not a reward',
    rewards: [{ kind: 'salary', amount: 1 }],
  }), RULE_ERRORS.REWARD_FORBIDDEN);
  expectRules(() => mini.planHostRewards({
    gameId: 'scavenge-sweep',
    score: 1,
    leaderboardSafe: false,
    rationale: 'credits are not gold',
    rewards: [{ kind: 'resource', resource: 'credits', amount: 1 }],
  }), RULE_ERRORS.REWARD_FORBIDDEN);
  expectRules(() => mini.planHostRewards({
    gameId: 'scavenge-sweep',
    score: 1,
    leaderboardSafe: false,
    rationale: 'no store',
    rewards: [{ kind: 'iap', sku: 'gold.pack' }],
  }), RULE_ERRORS.REWARD_FORBIDDEN);
  expectRules(() => mini.planHostRewards({
    gameId: 'power-balance',
    score: 8,
    leaderboardSafe: true,
    deterministic: false,
    rationale: 'missing determinism',
    rewards: [],
  }), RULE_ERRORS.REWARD_FORBIDDEN);
});

test('scoring sources stay off the kernel and Godot shells stay unbound', () => {
  const files = [];
  walk(RULES_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  walk(GAMES_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 4);
  for (let i = 0; i < files.length; i += 1) {
    const source = fs.readFileSync(files[i], 'utf8');
    const label = path.relative(ROOT, files[i]);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    assert.strictEqual(source.includes("require('../gold'"), false, label);
    assert.strictEqual(source.includes("require('../infrastructure'"), false, label);
    assert.strictEqual(source.includes("require('../maintenance'"), false, label);
    assert.strictEqual(source.includes('host/minigames'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }

  const scenes = ['scavenge_sweep.tscn', 'pipe_patch.tscn', 'power_balance.tscn'];
  for (let i = 0; i < scenes.length; i += 1) {
    const text = fs.readFileSync(path.join(GODOT_DIR, scenes[i]), 'utf8');
    assert.match(text, /type="Control"/);
    assert.match(text, /disabled = true/);
    assert.match(text, /text = "TEMPORARY"/);
    assert.ok(text.split('type="Button"').length - 1 >= 2, scenes[i]);
    assert.strictEqual(text.includes('simulation/kernel'), false);
  }
  const readme = fs.readFileSync(path.join(GODOT_DIR, 'README.md'), 'utf8');
  assert.match(readme, /Not a playable Godot runtime/);
  assert.match(readme, /may be missing/);
  assert.match(readme, /scavenge_sweep\.tscn/);
  const design = fs.readFileSync(path.join(GAMES_DIR, 'MINIGAMES.md'), 'utf8');
  assert.match(design, /leaderboardSafe/);
  assert.match(design, /gold\.credit/);
  assert.match(design, /not required to survive/i);
  assert.match(design, /score-last100-minigame\.js/);
  const project = fs.readFileSync(path.join(ROOT, 'games', 'the-last-100', 'godot', 'project.godot'), 'utf8');
  assert.strictEqual(project.includes('scavenge_sweep'), false);
  assert.strictEqual(project.includes('pipe_patch'), false);
  assert.strictEqual(project.includes('power_balance'), false);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});

test('Node input-log scorer reuses JS rules without touching the kernel', () => {
  const { spawnSync } = require('node:child_process');
  const os = require('node:os');
  const {
    scoreMinigameLog,
    writeMinigameResult,
  } = require('../games/the-last-100/host/scoreMinigameLog');
  const opened = createGame('scavenge-sweep', 11);
  const inputs = [];
  let state = opened;
  for (let step = 0; step < opened.timeLimit; step += 1) {
    const spawn = opened.board.spawns[step];
    const input = { type: 'sweep', lane: spawn.lane, step };
    inputs.push(input);
    state = applyInput(state, input);
  }
  const direct = finish(state);
  const scored = scoreMinigameLog({
    gameId: 'scavenge-sweep',
    seed: 11,
    inputs,
  });
  assert.strictEqual(scored.ok, true);
  assert.strictEqual(scored.playable, false);
  assert.strictEqual(scored.appliedToKernel, false);
  assert.strictEqual(scored.score, direct.score);
  assert.deepStrictEqual(scored.rewards, direct.rewards);
  assert.strictEqual(scored.transcriptDigest, direct.transcriptDigest);
  assert.strictEqual(scored.resultDigest, direct.resultDigest);

  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-scavenge-'));
  try {
    const written = writeMinigameResult({
      gameId: 'scavenge-sweep',
      seed: 11,
      inputs,
    }, { outDir });
    assert.strictEqual(written.doc.appliedToKernel, false);
    assert.strictEqual(written.doc.score, direct.score);
    const onDisk = JSON.parse(fs.readFileSync(written.outPath, 'utf8'));
    assert.strictEqual(onDisk.resultDigest, direct.resultDigest);

    const inputPath = path.join(outDir, 'input log.json');
    const cliOut = path.join(outDir, 'cli results');
    fs.writeFileSync(inputPath, JSON.stringify({ gameId: 'scavenge-sweep', seed: 11, inputs }));
    const cli = spawnSync(process.execPath, [
      path.join(ROOT, 'scripts', 'score-last100-minigame.js'),
      '--out', cliOut, '--in', inputPath, '--write',
    ], { encoding: 'utf8' });
    assert.strictEqual(cli.status, 0, cli.stderr);
    const cliResult = JSON.parse(cli.stdout);
    assert.strictEqual(cliResult.resultDigest, direct.resultDigest);
    assert.strictEqual(cliResult.appliedToKernel, false);
    assert.strictEqual(cliResult.outPath, path.join(cliOut, 'scavenge_result.json'));
    assert.strictEqual(JSON.parse(fs.readFileSync(cliResult.outPath, 'utf8')).resultDigest, direct.resultDigest);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  const gdscript = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'scavenge_sweep_rules.gd'),
    'utf8',
  );
  assert.match(gdscript, /const TIME_LIMIT := 8/);
  assert.match(gdscript, /"spare-parts"/);
  assert.match(gdscript, /"appliedToKernel": false/);
  assert.strictEqual(gdscript.includes('simulation/kernel'), false);
});

test('digests and item-drop grant edges stay stable under fuzz', () => {
  const {
    resultDigest,
    ERROR_CODES: SHARED_ERRORS,
  } = require('../games/the-last-100/minigames/shared');
  const mini = createMinigameRules();
  assert.strictEqual(mini.planMinigameGrants, mini.planHostRewards);

  function siteBoard(kind) {
    const sites = [];
    for (let site = 0; site < 6; site += 1) sites.push({ site, kind });
    return sites;
  }

  // Finish without inputs: optional stubs score 0 with a stable digest.
  for (const gameId of ['scavenge-sweep', 'pipe-patch', 'power-balance', 'ruin-crawl']) {
    const empty = finish(createGame(gameId, 3));
    assert.strictEqual(empty.score, 0);
    assert.deepStrictEqual(empty.rewards, []);
    assert.ok(typeof empty.resultDigest === 'string' && empty.resultDigest.length === 8);
    assert.deepStrictEqual(finish(createGame(gameId, 3)).resultDigest, empty.resultDigest);
  }
  expectGame(() => finish(createGame('cache-crack', 3)), GAME_ERRORS.INVALID_STATE);
  expectGame(() => finish(createGame('raid-hold', 3)), GAME_ERRORS.INVALID_STATE);

  // Duplicate step and invalid action ids/types reject without mutating state.
  let ruin = createGame('ruin-crawl', 3, { sites: siteBoard('metal') });
  ruin = applyInput(ruin, { type: 'enter', site: 0, step: 0 });
  expectGame(
    () => applyInput(ruin, { type: 'enter', site: 0, step: 0 }),
    GAME_ERRORS.STEP_OUT_OF_ORDER,
  );
  expectGame(
    () => applyInput(createGame('ruin-crawl', 3, { sites: siteBoard('metal') }), {
      type: 'attack',
      site: 0,
      step: 0,
    }),
    GAME_ERRORS.INVALID_INPUT,
  );
  expectGame(
    () => applyInput(createGame('scavenge-sweep', 3, { spawns: laneBoard('food') }), {
      type: 'nope',
      lane: 0,
      step: 0,
      actionId: 'sweep',
    }),
    GAME_ERRORS.INVALID_INPUT,
  );

  // rewardCanon: item kinds digest; null/unknown kinds do not invent infra digests.
  const itemDigest = resultDigest(
    'ruin-crawl',
    '1',
    40,
    [{ kind: 'item', itemId: 'item.tool.crowbar', conditionId: 'good', instanceId: '1:item:0' }],
    't',
  );
  assert.strictEqual(
    resultDigest(
      'ruin-crawl',
      '1',
      40,
      [{ kind: 'item', itemId: 'item.tool.crowbar', conditionId: 'good', instanceId: '1:item:0' }],
      't',
    ),
    itemDigest,
  );
  assert.notStrictEqual(
    itemDigest,
    resultDigest(
      'ruin-crawl',
      '1',
      40,
      [{ kind: 'resource', resource: 'construction-material', amount: 1 }],
      't',
    ),
  );
  expectGame(() => resultDigest('g', '1', 1, [null], 't'), SHARED_ERRORS.INVALID_STATE);
  expectGame(() => resultDigest('g', '1', 1, [{ kind: 'mystery' }], 't'), SHARED_ERRORS.INVALID_STATE);

  const basePlan = {
    gameId: 'ruin-crawl',
    score: 40,
    leaderboardSafe: false,
    rationale: 'offline bonus',
    deterministic: true,
    rewards: [],
  };

  // Empty / missing itemDrops plan zero item grants.
  assert.deepStrictEqual(mini.planMinigameGrants({ ...basePlan }).calls, []);
  assert.deepStrictEqual(mini.planMinigameGrants({ ...basePlan, itemDrops: [] }).calls, []);

  // Malformed itemDrops reject; incomplete drops do not invent grants.
  expectRules(
    () => mini.planMinigameGrants({ ...basePlan, itemDrops: 'nope' }),
    RULE_ERRORS.INVALID_RESULT,
  );
  expectRules(
    () => mini.planMinigameGrants({ ...basePlan, itemDrops: [null] }),
    RULE_ERRORS.INVALID_RESULT,
  );
  expectRules(
    () => mini.planMinigameGrants({ ...basePlan, itemDrops: [{}] }),
    RULE_ERRORS.INVALID_RESULT,
  );
  expectRules(
    () => mini.planMinigameGrants({
      ...basePlan,
      itemDrops: [{ itemId: 'item.tool.crowbar', conditionId: 'good' }],
    }),
    RULE_ERRORS.INVALID_RESULT,
  );

  const itemRewardPlan = mini.planMinigameGrants({
    ...basePlan,
    rewards: [{
      kind: 'item',
      itemId: 'item.tool.crowbar',
      conditionId: 'good',
      instanceId: 'reward:0',
      name: 'Crowbar',
      tradeValue: 14,
    }],
  });
  assert.strictEqual(itemRewardPlan.calls.length, 1);
  assert.strictEqual(itemRewardPlan.calls[0].api, 'host-item-grant');
  assert.strictEqual(itemRewardPlan.calls[0].itemId, 'item.tool.crowbar');

  // Ruin Crawl top band keeps resource digests stable while still granting item drops.
  let top = createGame('ruin-crawl', 5, { sites: siteBoard('construction-material') });
  for (let step = 0; step < 6; step += 1) {
    top = applyInput(top, { type: 'enter', site: step, step });
  }
  const topped = finish(top);
  assert.strictEqual(topped.score, 100);
  assert.ok(Array.isArray(topped.itemDrops) && topped.itemDrops.length === 2);
  const withoutItems = resultDigest(
    topped.gameId,
    topped.seed,
    topped.score,
    topped.rewards,
    topped.transcriptDigest,
  );
  assert.strictEqual(topped.resultDigest, withoutItems);
  const planned = mini.planMinigameGrants(topped);
  const itemCalls = planned.calls.filter((call) => call.api === 'host-item-grant');
  assert.strictEqual(itemCalls.length, 2);
  assert.ok(itemCalls.every((call) => typeof call.itemId === 'string' && call.itemId.length > 0));
  assert.ok(itemCalls.every((call) => typeof call.instanceId === 'string' && call.instanceId.length > 0));
});
