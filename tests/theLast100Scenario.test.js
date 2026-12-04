'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { createKernel, loadKernel, replay } = require('../simulation/kernel');
const {
  acceptCrew,
  runSliceAScenario,
} = require('../games/the-last-100/host');

function outcome(result) {
  return {
    size: result.crew.size,
    cost: result.crew.cost,
    gold: result.gold.remaining,
    kernelGold: result.gold.kernel,
    room: result.construction.completedRoomIds.slice(),
    laborHours: result.construction.laborHours,
    locked: result.labor.locked,
    job: result.labor.lockedJobId,
    fromBand: result.teaching.fromBand,
    toBand: result.teaching.toBand,
    kernelLevel: result.teaching.kernelLevel,
    dark: result.infrastructure.downstreamDark,
    pause: result.infrastructure.pauseAcknowledged,
    tick: result.tick,
    trade: result.features.trade,
    refugees: result.features.refugees,
    td: result.features.tdLevels,
  };
}

function continueFromCheckpoint(result) {
  const kernel = loadKernel(result.checkpoint.json);
  const rest = result.batches.slice(result.checkpoint.batchCount);
  for (let i = 0; i < rest.length; i += 1) kernel.apply(rest[i]);
  return kernel;
}

test('mixed crew scenario binds Slice A to the kernel', () => {
  const result = runSliceAScenario({ seed: 1, templateId: 'crew.shape.mixed' });
  assert.strictEqual(result.playable, false);
  assert.strictEqual(result.godot, false);
  assert.strictEqual(result.kernelBound, true);
  assert.strictEqual(result.scenarioId, 'the-last-100.slice-a');
  assert.ok(result.crew.size >= 4);
  assert.ok(result.crew.size <= result.crew.capacity);
  assert.strictEqual(result.crew.capacity, 100);
  assert.ok(result.crew.cost <= result.crew.budget);
  assert.notStrictEqual(result.crew.cost, result.gold.spent);
  assert.strictEqual(result.gold.salaryDebits, 0);
  assert.strictEqual(result.gold.kernel, result.gold.remaining);
  assert.strictEqual(result.gold.remaining, result.gold.starting - result.gold.spent);
  assert.ok(result.gold.spent > 0);
  assert.deepStrictEqual(result.construction.completedRoomIds, ['room.hydroponics']);
  assert.strictEqual(result.tick, result.construction.laborHours + result.teaching.ticks);
  assert.strictEqual(result.labor.locked, true);
  assert.strictEqual(typeof result.labor.lockedJobId, 'string');
  assert.strictEqual(result.teaching.fromBand, 'novice');
  assert.notStrictEqual(result.teaching.toBand, 'novice');
  assert.strictEqual(result.teaching.kernelLevel, 11);
  assert.strictEqual(result.infrastructure.downstreamDark, true);
  assert.strictEqual(result.infrastructure.pauseRequested, true);
  assert.strictEqual(result.infrastructure.pauseAcknowledged, true);
  assert.deepStrictEqual(result.infrastructure.graph, {
    edges: [{
      id: 'cable.gen-vent',
      from: 'room.generator',
      to: 'room.ventilation',
      network: 'power',
    }],
    brokenEdgeIds: ['cable.gen-vent'],
  });
  assert.strictEqual(result.supplyStocksSimulated, true);
  assert.ok(result.resources.food < result.supplies.starting.food);
  assert.ok(result.resources.water < result.supplies.starting.water);
  assert.strictEqual(result.resources.oxygen, 0);
  assert.strictEqual(result.resources.power, result.supplies.starting.power);
  assert.strictEqual(result.infrastructure.generatorLive, true);
  assert.strictEqual(result.supplies.tick0Days, 3);
  const memberCount = result.crew.members.reduce((sum, line) => sum + line.count, 0);
  assert.strictEqual(memberCount, result.crew.size);
  assert.ok(result.crew.members.length >= 1);
  assert.strictEqual(result.features.trade, false);
  assert.strictEqual(result.features.refugees, false);
  assert.strictEqual(result.features.tdLevels, false);
  assert.ok(result.outOfScope.includes('trade'));
  assert.ok(result.outOfScope.includes('refugees'));
  assert.ok(result.outOfScope.includes('td-levels'));

  const state = replay(result.seed, result.batches).exportState();
  assert.strictEqual(replay(result.seed, result.batches).stateHash(), result.stateHash);
  assert.strictEqual(state.inventories.e1.gold, result.gold.remaining);
  assert.strictEqual(Object.hasOwn(state.inventories.e1, 'metal'), false);
  assert.strictEqual(state.entities[result.teaching.learnerId].components.band, result.teaching.toBand);
  assert.strictEqual(state.entities.e1.components.powerAlert, 'room.ventilation power dark');
  const goldMoves = state.journal.filter((event) => event.type === 'resource-produced' || event.type === 'resource-consumed');
  const goldOnly = goldMoves.filter((event) => event.resource === 'gold');
  assert.deepStrictEqual(goldOnly.map((event) => [event.type, event.amount]), [
    ['resource-produced', result.gold.starting],
    ['resource-consumed', result.gold.spent],
  ]);
});

test('the same seed reloads mid-run and other seeds keep the outcomes', () => {
  const first = runSliceAScenario({ seed: 1 });
  const second = runSliceAScenario({ seed: 1 });
  assert.strictEqual(first.stateHash, second.stateHash);
  const resumed = continueFromCheckpoint(first);
  assert.strictEqual(resumed.stateHash(), first.stateHash);
  assert.strictEqual(resumed.tick, first.tick);

  const seeds = [1, 2, 7];
  const outcomes = seeds.map((seed) => outcome(runSliceAScenario({ seed })));
  assert.deepStrictEqual(outcomes[1], outcomes[0]);
  assert.deepStrictEqual(outcomes[2], outcomes[0]);
  const hashes = seeds.map((seed) => runSliceAScenario({ seed }).stateHash);
  assert.notStrictEqual(hashes[0], hashes[1]);
  assert.notStrictEqual(hashes[1], hashes[2]);
});

test('both founding shapes fit the point budget and do not spend Gold', () => {
  const generalists = acceptCrew('crew.shape.generalist-heavy');
  const experts = acceptCrew('crew.shape.expert-heavy');
  assert.ok(generalists.size > experts.size);
  assert.ok(generalists.size <= 100);
  assert.ok(experts.size <= 100);
  assert.ok(generalists.cost <= 100);
  assert.ok(experts.cost <= 100);
  assert.ok(experts.cost > generalists.cost);
  assert.throws(() => acceptCrew({
    members: [{ archetype: 'expert', count: 5 }],
  }));
  const kernel = createKernel({ seed: 1 });
  assert.strictEqual(kernel.exportState().journal.length, 0);
});

test('expert-only Slice A rosters keep their founders and skip the lesson', () => {
  for (const options of [
    { templateId: 'crew.shape.expert-heavy' },
    { crewSelection: { members: [{ archetype: 'expert', count: 4 }] } },
  ]) {
    const result = runSliceAScenario(options);
    assert.deepStrictEqual(result.crew.members, [{ archetype: 'expert', count: 4 }]);
    assert.strictEqual(result.teaching, null);
    assert.strictEqual(result.tick, result.construction.laborHours);
    assert.ok(result.batches.flat().every((command) => command.type !== 'teach'));
    const state = continueFromCheckpoint(result).exportState();
    assert.deepStrictEqual(
      Object.values(state.entities).filter((entity) => entity.components.archetype)
        .map((entity) => entity.components.archetype),
      ['expert', 'expert', 'expert', 'expert'],
    );
  }
});

test('harsh difficulty is recorded and does not change the Gold debit', () => {
  const standard = runSliceAScenario({ seed: 3, difficultyId: 'standard' });
  const harsh = runSliceAScenario({ seed: 3, difficultyId: 'harsh' });
  assert.strictEqual(harsh.difficultyId, 'harsh');
  assert.strictEqual(harsh.gold.remaining, standard.gold.remaining);
  assert.strictEqual(harsh.tick, standard.tick);
  assert.notStrictEqual(harsh.stateHash, standard.stateHash);
  const resumed = loadKernel(harsh.checkpoint.json);
  assert.strictEqual(resumed.exportState().inventories.e1.gold, harsh.gold.remaining);
});
