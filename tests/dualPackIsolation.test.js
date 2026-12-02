'use strict';

/**
 * Both scenario hosts drive the same public kernel API.
 * Worlds stay isolated: Last 100 Gold is not Ridge Watch scrap,
 * and running one pack does not leak into the other.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { replay } = require('../simulation/kernel');
const { runSliceAScenario } = require('../games/the-last-100/host');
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
  const lastFirst = runSliceAScenario({ seed: SEED });
  const demoAfterLast = runDemoOutpostScenario({ seed: SEED });
  const demoFirst = runDemoOutpostScenario({ seed: SEED });
  const lastAfterDemo = runSliceAScenario({ seed: SEED });

  assert.strictEqual(lastFirst.stateHash, lastAfterDemo.stateHash);
  assert.strictEqual(demoAfterLast.stateHash, demoFirst.stateHash);
  assert.notStrictEqual(lastFirst.stateHash, demoFirst.stateHash);
  assert.strictEqual(replay(SEED, lastFirst.batches).stateHash(), lastFirst.stateHash);
  assert.strictEqual(replay(SEED, demoFirst.batches).stateHash(), demoFirst.stateHash);
});

test('pack ids and resource vocabularies stay on their own worlds', () => {
  const last = runSliceAScenario({ seed: SEED });
  const demo = runDemoOutpostScenario({ seed: SEED });
  const lastState = worldOf(last);
  const demoState = worldOf(demo);

  assert.strictEqual(PACK_ID, 'demo-outpost');
  assert.strictEqual(demo.packId, 'demo-outpost');
  assert.strictEqual(last.scenarioId, 'the-last-100.slice-a');
  assert.notStrictEqual(demo.packId, last.scenarioId);
  assert.ok(last.scenarioId.indexOf('the-last-100') === 0);
  assert.ok(demo.packId.indexOf('the-last-100') === -1);

  const lastResources = resourceNames(lastState);
  const demoResources = resourceNames(demoState);
  assert.ok(lastResources.includes('gold'));
  assert.ok(!lastResources.includes('scrap'));
  assert.ok(!lastResources.includes('rations'));
  assert.ok(demoResources.includes('scrap'));
  assert.ok(demoResources.includes('rations'));
  assert.ok(!demoResources.includes('gold'));
  assert.notDeepStrictEqual(lastResources, demoResources);

  assert.strictEqual(Object.hasOwn(lastState.inventories.e1, 'gold'), true);
  assert.strictEqual(Object.hasOwn(lastState.inventories.e1, 'scrap'), false);
  assert.strictEqual(Object.hasOwn(lastState.inventories.e1, 'rations'), false);
  assert.strictEqual(Object.hasOwn(demoState.inventories.e1, 'scrap'), true);
  assert.strictEqual(Object.hasOwn(demoState.inventories.e1, 'rations'), true);
  assert.strictEqual(Object.hasOwn(demoState.inventories.e1, 'gold'), false);

  assert.strictEqual(demoState.entities.e1.components.packId, 'demo-outpost');
  assert.notStrictEqual(demoState.entities.e1.components.packId, 'the-last-100');
  assert.strictEqual(Object.hasOwn(lastState.entities.e1.components, 'packId'), false);
  assert.deepStrictEqual(last.construction.completedRoomIds, ['room.hydroponics']);
  assert.ok(demo.rooms.includes('room.lookout'));
  assert.ok(!demo.rooms.includes('room.hydroponics'));
  assert.ok(!last.construction.completedRoomIds.includes('room.lookout'));

  const lastMoves = lastState.journal
    .filter((event) => event.resource)
    .map((event) => event.resource);
  const demoMoves = demoState.journal
    .filter((event) => event.resource)
    .map((event) => event.resource);
  assert.ok(lastMoves.includes('gold'));
  assert.ok(!lastMoves.includes('scrap'));
  assert.ok(!lastMoves.includes('rations'));
  assert.ok(demoMoves.includes('scrap'));
  assert.ok(demoMoves.includes('rations'));
  assert.ok(!demoMoves.includes('gold'));
});

test('neither host file pulls the other pack into its world', () => {
  const lastHost = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'host', 'index.js'),
    'utf8',
  );
  const demoHost = fs.readFileSync(
    path.join(ROOT, 'games', 'demo-outpost', 'host', 'index.js'),
    'utf8',
  );
  assert.doesNotMatch(lastHost, /demo-outpost|ridge-watch|rations/);
  assert.doesNotMatch(demoHost, /games\/the-last-100|slice-a|hydroponics/);

  const last = runSliceAScenario({ seed: SEED });
  const demo = runDemoOutpostScenario({ seed: SEED });
  const lastText = JSON.stringify(worldOf(last));
  const demoText = JSON.stringify(worldOf(demo));
  assert.match(lastText, /"gold"/);
  assert.doesNotMatch(lastText, /"scrap"|"rations"|"demo-outpost"|"room\.lookout"/);
  assert.match(demoText, /"scrap"/);
  assert.match(demoText, /"rations"/);
  assert.match(demoText, /"demo-outpost"/);
  assert.doesNotMatch(demoText, /"gold"|"room\.hydroponics"|"the-last-100"/);
});
