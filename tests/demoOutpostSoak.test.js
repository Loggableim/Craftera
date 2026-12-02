'use strict';

/**
 * Bounded Ridge Watch soak: 7 days (336 ticks), hash replay.
 * Not a 365-day acceptance run and not a product.
 */

const test = require('node:test');
const assert = require('node:assert');

const {
  PACK_ID,
  SOAK_DAYS,
  SOAK_DAYS_MAX,
  loadKernel,
  replay,
  runDemoOutpostSoak,
} = require('../games/demo-outpost/host');

const CI_MS = 30000;

function continueFromCheckpoint(result) {
  const kernel = loadKernel(result.checkpoint.json);
  const rest = result.batches.slice(result.checkpoint.batchCount);
  for (let i = 0; i < rest.length; i += 1) kernel.apply(rest[i]);
  return kernel;
}

test('seven Ridge Watch days reach 336 ticks and replay the same hash', () => {
  const result = runDemoOutpostSoak({ seed: 1, days: 7 });
  assert.strictEqual(result.soak, true);
  assert.strictEqual(result.playable, false);
  assert.strictEqual(result.product, false);
  assert.strictEqual(result.godot, false);
  assert.strictEqual(result.packId, PACK_ID);
  assert.notStrictEqual(result.packId, 'the-last-100');
  assert.strictEqual(result.days, SOAK_DAYS);
  assert.strictEqual(result.ticksPerDay, 48);
  assert.strictEqual(result.ticks, 336);
  assert.strictEqual(result.tick, 336);
  assert.ok(result.durationMs < CI_MS, `soak took ${result.durationMs}ms`);

  assert.strictEqual(result.stocks.rations, 5);
  assert.strictEqual(result.stocks.scrap, 12);
  assert.strictEqual(result.stocks.water, 0);
  assert.strictEqual(result.stocks.charge, 0);

  const replayed = replay(result.seed, result.batches);
  assert.strictEqual(replayed.stateHash(), result.stateHash);
  assert.strictEqual(replayed.tick, 336);
  assert.strictEqual(replayed.exportState().entities.e1.components.packId, 'demo-outpost');
  assert.strictEqual(Object.hasOwn(replayed.exportState().resources, 'gold'), false);
});

test('the same soak seed reloads mid-run and stays under the CI bound', () => {
  const first = runDemoOutpostSoak({ seed: 1, days: 7 });
  const second = runDemoOutpostSoak({ seed: 1, days: 7 });
  assert.strictEqual(first.stateHash, second.stateHash);
  const resumed = continueFromCheckpoint(first);
  assert.strictEqual(resumed.stateHash(), first.stateHash);
  assert.strictEqual(resumed.tick, first.tick);

  const other = runDemoOutpostSoak({ seed: 2, days: 7 });
  assert.strictEqual(other.tick, 336);
  assert.deepStrictEqual(other.stocks, first.stocks);
  assert.notStrictEqual(other.stateHash, first.stateHash);

  const wall = first.durationMs + second.durationMs + other.durationMs;
  assert.ok(wall < CI_MS, `three soaks took ${wall}ms`);
});

test('soak will not pretend to be a 365-day acceptance run', () => {
  const result = runDemoOutpostSoak({ seed: 3 });
  assert.strictEqual(result.days, 7);
  assert.ok(result.tick < 365);
  assert.notStrictEqual(result.tick, 365 * 48);
  assert.throws(
    () => runDemoOutpostSoak({ seed: 1, days: 365 }),
    (err) => err.code === 'soak-too-long' && err.message.indexOf(String(SOAK_DAYS_MAX)) !== -1,
  );
  assert.throws(() => runDemoOutpostSoak({ seed: 1, days: 0 }));
});
