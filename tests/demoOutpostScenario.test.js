'use strict';

/**
 * Headless Ridge Watch smoke on the generic kernel.
 * Proves a second content pack binds without becoming a product
 * and without loading The Last 100.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { createKernel, loadKernel, replay } = require('../simulation/kernel');
const {
  PACK_ID,
  loadPack,
  runDemoOutpostScenario,
} = require('../games/demo-outpost/host');

const ROOT = path.resolve(__dirname, '..');
const HOST_DIR = path.join(ROOT, 'games', 'demo-outpost', 'host');

function continueFromCheckpoint(result) {
  const kernel = loadKernel(result.checkpoint.json);
  const rest = result.batches.slice(result.checkpoint.batchCount);
  for (let i = 0; i < rest.length; i += 1) kernel.apply(rest[i]);
  return kernel;
}

function stocksOf(result) {
  return {
    rations: result.stocks.rations,
    scrap: result.stocks.scrap,
    water: result.stocks.water,
    charge: result.stocks.charge,
    tick: result.tick,
    packId: result.packId,
  };
}

test('Ridge Watch scenario binds demo-outpost, not the-last-100', () => {
  const pack = loadPack();
  assert.strictEqual(pack.manifest.id, 'demo-outpost');
  assert.notStrictEqual(pack.manifest.id, 'the-last-100');
  assert.strictEqual(PACK_ID, 'demo-outpost');

  const result = runDemoOutpostScenario({ seed: 1 });
  assert.strictEqual(result.playable, false);
  assert.strictEqual(result.product, false);
  assert.strictEqual(result.godot, false);
  assert.strictEqual(result.kernelBound, true);
  assert.strictEqual(result.packId, 'demo-outpost');
  assert.notStrictEqual(result.packId, 'the-last-100');
  assert.strictEqual(result.purpose, 'smoke-scenario');
  assert.strictEqual(result.scenarioId, 'demo-outpost.ridge-watch');
  assert.strictEqual(result.ticksPerDay, 48);
  assert.strictEqual(result.tickDurationMinutes, 30);
  assert.strictEqual(result.tick, 48);
  assert.notStrictEqual(result.ticksPerDay, 24);

  assert.ok(result.rooms.includes('room.lookout'));
  assert.ok(result.rooms.includes('room.radio-hut'));
  assert.ok(!result.rooms.includes('room.hydroponics'));
  assert.deepStrictEqual(result.resourceIds, ['rations', 'water', 'charge', 'scrap']);
  assert.ok(!result.resourceIds.includes('gold'));

  assert.strictEqual(result.stocks.rations, result.rationProduce - result.rationConsume);
  assert.strictEqual(result.stocks.scrap, result.startingScrap - result.scrapConsume);
  assert.strictEqual(result.stocks.rations, 3);
  assert.strictEqual(result.stocks.scrap, 9);
  assert.strictEqual(result.stocks.water, 0);
  assert.strictEqual(result.stocks.charge, 0);

  const state = replay(result.seed, result.batches).exportState();
  assert.strictEqual(replay(result.seed, result.batches).stateHash(), result.stateHash);
  assert.strictEqual(state.entities[result.stockId].components.packId, 'demo-outpost');
  assert.notStrictEqual(state.entities[result.stockId].components.packId, 'the-last-100');
  assert.strictEqual(state.entities[result.stockId].components.setting, 'surface-ridge');
  assert.deepStrictEqual(state.entities[result.stockId].components.rooms, result.rooms);
  assert.strictEqual(state.inventories.e1.rations, 3);
  assert.strictEqual(state.inventories.e1.scrap, 9);
  assert.strictEqual(Object.hasOwn(state.inventories.e1, 'gold'), false);
  assert.strictEqual(Object.hasOwn(state.resources, 'gold'), false);

  const moves = state.journal.filter((event) => (
    event.type === 'resource-produced' || event.type === 'resource-consumed'
  ));
  assert.deepStrictEqual(moves.map((event) => [event.type, event.resource, event.amount]), [
    ['resource-produced', 'scrap', result.startingScrap],
    ['resource-produced', 'rations', result.rationProduce],
    ['resource-consumed', 'rations', result.rationConsume],
    ['resource-consumed', 'scrap', result.scrapConsume],
  ]);
});

test('the same seed reloads mid-run and other seeds keep the stocks', () => {
  const first = runDemoOutpostScenario({ seed: 1 });
  const second = runDemoOutpostScenario({ seed: 1 });
  assert.strictEqual(first.stateHash, second.stateHash);
  const resumed = continueFromCheckpoint(first);
  assert.strictEqual(resumed.stateHash(), first.stateHash);
  assert.strictEqual(resumed.tick, first.tick);
  assert.strictEqual(resumed.exportState().inventories.e1.rations, first.stocks.rations);
  assert.strictEqual(resumed.exportState().inventories.e1.scrap, first.stocks.scrap);

  const loaded = loadKernel(first.checkpoint.json);
  assert.strictEqual(loaded.stateHash(), first.checkpoint.stateHash);
  assert.strictEqual(loaded.tick, 0);
  assert.strictEqual(loaded.exportState().inventories.e1.rations, first.rationProduce);
  assert.strictEqual(loaded.exportState().inventories.e1.scrap, first.startingScrap);

  const seeds = [1, 2, 7];
  const outcomes = seeds.map((seed) => stocksOf(runDemoOutpostScenario({ seed })));
  assert.deepStrictEqual(outcomes[1], outcomes[0]);
  assert.deepStrictEqual(outcomes[2], outcomes[0]);
  const hashes = seeds.map((seed) => runDemoOutpostScenario({ seed }).stateHash);
  assert.notStrictEqual(hashes[0], hashes[1]);
  assert.notStrictEqual(hashes[1], hashes[2]);
});

test('host stays a smoke proof and does not import The Last 100', () => {
  const result = runDemoOutpostScenario({ seed: 3 });
  assert.strictEqual(result.playable, false);
  assert.strictEqual(result.product, false);
  assert.strictEqual(result.godot, false);
  const kernel = createKernel({ seed: 1 });
  assert.strictEqual(kernel.exportState().journal.length, 0);

  const hostJs = fs.readFileSync(path.join(HOST_DIR, 'index.js'), 'utf8');
  assert.doesNotMatch(hostJs, /games\/the-last-100|slice-a/);
  assert.match(hostJs, /simulation\/kernel/);
  assert.doesNotMatch(hostJs, /hydroponics|refugee|tower-defense/i);
});
