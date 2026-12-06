'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createKernel } = require('../simulation/kernel');
const { createBenchmarkLedger } = require('../games/the-last-100/benchmark/ledger');
const { runSurvivalBenchmark, VERSION } = require('../games/the-last-100/benchmark');

const resourceNames = ['food', 'water', 'oxygen', 'power', 'fuel', 'ammunition'];
const stockId = 'e1';
const command = (type, payload) => ({ type, payload });

function bunker({ residents = 100, stocks = {}, builtRooms = [], tick = 0, seed = 1 } = {}) {
  const kernel = createKernel({ seed });
  const commands = [
    command('create-entity', { components: { builtRooms } }),
    ...resourceNames.map((name) => command('define-resource', { name, unit: 'count' })),
    command('open-inventory', { id: stockId }),
    ...Object.entries(stocks).map(([resource, amount]) => command('produce', { id: stockId, resource, amount })),
  ];
  for (let index = 0; index < residents; index += 1) {
    commands.push(
      command('create-entity', {}),
      command('begin-life', { id: `e${index + 2}`, age: 30, lifespan: 10000 }),
    );
  }
  if (tick > 0) commands.push(command('advance', { ticks: tick }));
  kernel.apply(commands);
  return kernel;
}

function run(kernel) {
  return runSurvivalBenchmark({ kernelSave: kernel.save(), stockId });
}

test('the frozen save is repeatable and leaves the original playable after extinction', () => {
  const kernel = bunker({ stocks: { food: 100, water: 100, oxygen: 100 } });
  const before = kernel.saveJson();
  const result = run(kernel);
  assert.deepEqual(runSurvivalBenchmark({ kernelSave: before, stockId }), result);
  assert.equal(result.version, VERSION);
  assert.equal(result.reason, 'extinction');
  assert.equal(result.residentsRemaining, 0);
  assert.equal(result.survivalTicks, 48);
  assert.equal(result.elapsedTicks, 72);
  assert.deepEqual(result.days.map((row) => row.residentsRemaining), [100, 100, 0]);
  assert.deepEqual(result.days[0].shortages, { food: 0, water: 0, oxygen: 0 });
  assert.deepEqual(result.days[1].shortages, { food: 100, water: 100, oxygen: 100 });
  assert.equal(kernel.saveJson(), before);
  kernel.apply([command('advance', { ticks: 1 })]);
  assert.equal(kernel.tick, 1);
  assert.equal(kernel.exportState().inventories[stockId].food, 100);
});

test('benchmark eligibility counts living residents and requires exactly 100', () => {
  for (const residents of [99, 101]) {
    assert.throws(() => run(bunker({ residents })), { code: 'population-ineligible' });
  }
  const survivorBunker = bunker({ residents: 101 });
  survivorBunker.apply([command('end-life', { id: 'e102', cause: 'test' })]);
  assert.equal(run(survivorBunker).initialResidents, 100);
});

test('preparation matters and the common scenario ignores live tick offset and world RNG', () => {
  const stocks = { food: 900, water: 300, oxygen: 300, power: 12, fuel: 20, ammunition: 3 };
  const bare = run(bunker({ stocks }));
  const builtRooms = ['room.hydroponics', 'room.security'];
  const prepared = run(bunker({ stocks, builtRooms }));
  const later = run(bunker({ stocks, builtRooms, seed: 777, tick: 17 }));
  assert.ok(prepared.survivalTicks > bare.survivalTicks);
  assert.deepEqual(prepared.days, later.days);
  assert.deepEqual(prepared.days[6].hazards, ['generator-outage']);
  assert.deepEqual(prepared.days[13].hazards, ['generator-outage', 'raid']);
  assert.equal(prepared.days[13].raidRepelled, true);
  assert.notEqual(prepared.checkpointHash, later.checkpointHash);
});

test('the 365-day cap is explicit and records survivors', () => {
  const result = run(bunker({
    stocks: { food: 40000, water: 40000, oxygen: 40000, power: 1000, fuel: 400, ammunition: 30 },
    builtRooms: ['room.hydroponics', 'room.security'],
  }));
  assert.equal(result.reason, 'time-limit');
  assert.equal(result.residentsRemaining, 100);
  assert.equal(result.survivalTicks, 365 * 24);
  assert.equal(result.elapsedTicks, result.survivalTicks);
  assert.deepEqual(result.days[29].hazards, ['filter-clog']);
});

test('the default ledger freezes the first authoritative run across restarts', (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-benchmark-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const kernel = bunker({ stocks: { food: 100, water: 100, oxygen: 100 } });
  const bunkerId = 'bunker-100';
  const checkpoint = { bunkerId, kernelSave: kernel.save(), stockId };
  const first = createBenchmarkLedger({ directory }).submit(checkpoint);
  kernel.apply([command('produce', { id: stockId, resource: 'food', amount: 500 })]);
  const replay = createBenchmarkLedger({ directory }).submit({
    bunkerId, kernelSave: kernel.save(), stockId,
  });
  assert.equal(first.result.survivalTicks, 48);
  assert.deepEqual(replay, first);
});
