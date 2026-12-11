'use strict';

/**
 * Both scenario hosts drive the same public kernel API.
 * Worlds stay isolated: Alpine Watch berries are not Ridge Watch rations,
 * and running one pack does not leak into the other.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { replay } = require('../simulation/kernel');
const { runDemoAlpineScenario } = require('../games/demo-alpine/host');
const { PACK_ID, runDemoOutpostScenario } = require('../games/demo-outpost/host');

const ROOT = path.resolve(__dirname, '..');
const SEED = 1;

function worldOf(result) {
  return replay(result.seed, result.batches).exportState();
}

function resourceNames(state) {
  return Object.keys(state.resources).sort();
}

test('the same seed runs both packs sequentially without leaking state', () => {
  const alpineFirst = runDemoAlpineScenario({ seed: SEED });
  const demoAfterAlpine = runDemoOutpostScenario({ seed: SEED });
  const demoFirst = runDemoOutpostScenario({ seed: SEED });
  const alpineAfterDemo = runDemoAlpineScenario({ seed: SEED });

  assert.strictEqual(alpineFirst.stateHash, alpineAfterDemo.stateHash);
  assert.strictEqual(demoAfterAlpine.stateHash, demoFirst.stateHash);
  assert.notStrictEqual(alpineFirst.stateHash, demoFirst.stateHash);
  assert.strictEqual(replay(SEED, alpineFirst.batches).stateHash(), alpineFirst.stateHash);
  assert.strictEqual(replay(SEED, demoFirst.batches).stateHash(), demoFirst.stateHash);
});

test('pack ids and resource vocabularies stay on their own worlds', () => {
  const alpine = runDemoAlpineScenario({ seed: SEED });
  const demo = runDemoOutpostScenario({ seed: SEED });
  const alpineState = worldOf(alpine);
  const demoState = worldOf(demo);

  assert.strictEqual(PACK_ID, 'demo-outpost');
  assert.strictEqual(demo.packId, 'demo-outpost');
  assert.strictEqual(alpine.packId, 'demo-alpine');
  assert.strictEqual(alpine.scenarioId, 'demo-alpine.alpine-watch');
  assert.notStrictEqual(demo.packId, alpine.scenarioId);
  assert.ok(alpine.packId.indexOf('demo-outpost') === -1);
  assert.ok(demo.packId.indexOf('demo-alpine') === -1);

  const alpineResources = resourceNames(alpineState);
  const demoResources = resourceNames(demoState);
  assert.ok(alpineResources.includes('berries'));
  assert.ok(alpineResources.includes('timber'));
  assert.ok(!alpineResources.includes('rations'));
  assert.ok(!alpineResources.includes('scrap'));
  assert.ok(demoResources.includes('scrap'));
  assert.ok(demoResources.includes('rations'));
  assert.ok(!demoResources.includes('berries'));
  assert.ok(!demoResources.includes('timber'));
  assert.notDeepStrictEqual(alpineResources, demoResources);

  assert.strictEqual(Object.hasOwn(alpineState.inventories.e1, 'berries'), true);
  assert.strictEqual(Object.hasOwn(alpineState.inventories.e1, 'timber'), true);
  assert.strictEqual(Object.hasOwn(alpineState.inventories.e1, 'rations'), false);
  assert.strictEqual(Object.hasOwn(alpineState.inventories.e1, 'scrap'), false);
  assert.strictEqual(Object.hasOwn(demoState.inventories.e1, 'scrap'), true);
  assert.strictEqual(Object.hasOwn(demoState.inventories.e1, 'rations'), true);
  assert.strictEqual(Object.hasOwn(demoState.inventories.e1, 'berries'), false);
  assert.strictEqual(Object.hasOwn(demoState.inventories.e1, 'timber'), false);

  assert.strictEqual(demoState.entities.e1.components.packId, 'demo-outpost');
  assert.strictEqual(alpineState.entities.e1.components.packId, 'demo-alpine');
  assert.notStrictEqual(demoState.entities.e1.components.packId, 'demo-alpine');

  assert.ok(alpine.rooms.includes('room.alpine-shed'));
  assert.ok(demo.rooms.includes('room.lookout'));
  assert.ok(!alpine.rooms.includes('room.lookout'));
  assert.ok(!demo.rooms.includes('room.alpine-shed'));

  const alpineMoves = alpineState.journal
    .filter((event) => event.resource)
    .map((event) => event.resource);
  const demoMoves = demoState.journal
    .filter((event) => event.resource)
    .map((event) => event.resource);
  assert.ok(alpineMoves.includes('berries'));
  assert.ok(alpineMoves.includes('timber'));
  assert.ok(!alpineMoves.includes('rations'));
  assert.ok(!alpineMoves.includes('scrap'));
  assert.ok(demoMoves.includes('scrap'));
  assert.ok(demoMoves.includes('rations'));
  assert.ok(!demoMoves.includes('berries'));
  assert.ok(!demoMoves.includes('timber'));
});

test('neither host file pulls the other pack into its world', () => {
  const alpineHost = fs.readFileSync(
    path.join(ROOT, 'games', 'demo-alpine', 'host', 'index.js'),
    'utf8',
  );
  const demoHost = fs.readFileSync(
    path.join(ROOT, 'games', 'demo-outpost', 'host', 'index.js'),
    'utf8',
  );
  assert.doesNotMatch(alpineHost, /demo-outpost|ridge-watch|rations/);
  assert.doesNotMatch(demoHost, /demo-alpine|alpine-watch|berries|timber/);

  const alpine = runDemoAlpineScenario({ seed: SEED });
  const demo = runDemoOutpostScenario({ seed: SEED });
  const alpineText = JSON.stringify(worldOf(alpine));
  const demoText = JSON.stringify(worldOf(demo));
  assert.match(alpineText, /"berries"/);
  assert.doesNotMatch(alpineText, /"scrap"|"rations"|"demo-outpost"|"room\.lookout"/);
  assert.match(demoText, /"scrap"/);
  assert.match(demoText, /"rations"/);
  assert.match(demoText, /"demo-outpost"/);
  assert.doesNotMatch(demoText, /"berries"|"timber"|"room\.shed"|"demo-alpine"/);
});
