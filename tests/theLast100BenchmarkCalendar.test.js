'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { createKernel } = require('../simulation/kernel');
const {
  CALENDAR_V1, CALENDAR_V2, DAYS_PER_YEAR, TICKS_PER_DAY, catalogLife, readCalendarId,
} = require('../games/the-last-100/host/calendar');
const { VERSION, VERSION_V2, runSurvivalBenchmark } = require('../games/the-last-100/benchmark');
const { createBenchmarkQueue, readBenchmarkRanking } = require('../games/the-last-100/benchmark/queue');

function createBunker(calendarId, life) {
  const kernel = createKernel({ seed: 1 });
  const stockId = 'e1';
  const components = { builtRooms: ['room.hydroponics', 'room.security'] };
  if (calendarId) components.calendarId = calendarId;
  const stock = { food: 40000, water: 40000, oxygen: 40000, power: 1000, fuel: 400, ammunition: 30 };
  const commands = [
    { type: 'create-entity', payload: { components } },
    ...Object.keys(stock).map((name) => ({ type: 'define-resource', payload: { name, unit: 'count' } })),
    { type: 'open-inventory', payload: { id: stockId } },
    ...Object.entries(stock).map(([resource, amount]) => ({ type: 'produce', payload: { id: stockId, resource, amount } })),
  ];
  for (let index = 0; index < 100; index += 1) {
    commands.push(
      { type: 'create-entity', payload: {} },
      { type: 'begin-life', payload: { id: 'e' + (index + 2), ...life } },
    );
  }
  kernel.apply(commands);
  return { kernel, stockId };
}

function evaluate(fixture, version) {
  return runSurvivalBenchmark({ version, kernelSave: fixture.kernel.save(), stockId: fixture.stockId });
}

function submission(fixture, bunkerId, version) {
  return { bunkerId, version, stockId: fixture.stockId, kernelSave: fixture.kernel.saveJson(),
    checkpointHash: fixture.kernel.stateHash() };
}

async function completed(queue, bunkerId) {
  for (let index = 0; index < 600; index += 1) {
    const status = queue.get(bunkerId);
    if (status.status !== 'pending') {
      assert.equal(status.status, 'completed', JSON.stringify(status));
      return status.result;
    }
    await delay(20);
  }
  assert.fail('Benchmark worker did not complete.');
}

test('calendar converts authored years to biological days and treats unmarked worlds as legacy', () => {
  assert.deepEqual(catalogLife(25, 90), { age: 9125, lifespan: 32850 });
  assert.deepEqual(catalogLife(25, 90, CALENDAR_V1), { age: 25, lifespan: 90 });
  assert.throws(() => catalogLife(90, 90), { code: 'invalid-calendar-life' });
  assert.throws(() => catalogLife(1, Number.MAX_SAFE_INTEGER), { code: 'invalid-calendar-life' });
  const legacy = createBunker(null, catalogLife(25, 90, CALENDAR_V1));
  assert.equal(readCalendarId(legacy.kernel.exportState(), legacy.stockId), CALENDAR_V1);
});

test('V2 runs 365 calendar days on a frozen copy of normal adults', () => {
  const fixture = createBunker(CALENDAR_V2, catalogLife(25, 90));
  const before = fixture.kernel.saveJson();
  const result = evaluate(fixture, VERSION_V2);
  assert.equal(result.version, VERSION_V2);
  assert.equal(result.checkpointHash, fixture.kernel.stateHash());
  assert.equal(result.reason, 'time-limit');
  assert.equal(result.survivalTicks, DAYS_PER_YEAR * TICKS_PER_DAY);
  assert.equal(result.residentsRemaining, 100);
  assert.deepEqual(result.days[13].hazards, ['generator-outage', 'raid']);
  assert.equal(fixture.kernel.saveJson(), before);
});

test('V2 ages in calendar days and V1 keeps its historical lifetime result', () => {
  const life = { age: 32848, lifespan: 32850 };
  const modern = createBunker(CALENDAR_V2, life);
  const legacy = createBunker(null, { age: 88, lifespan: 90 });
  const v2 = evaluate(modern, VERSION_V2);
  const v1 = evaluate(legacy, VERSION);
  assert.equal(v2.reason, 'extinction');
  assert.equal(v2.elapsedTicks, 2 * TICKS_PER_DAY);
  assert.equal(v2.survivalTicks, TICKS_PER_DAY);
  assert.equal(v2.residentsRemaining, 0);
  assert.equal(v1.version, VERSION);
  assert.equal(v1.survivalTicks, TICKS_PER_DAY);
  assert.deepEqual(evaluate(legacy, undefined), v1);
  assert.throws(() => evaluate(legacy, VERSION_V2), { code: 'benchmark-calendar-mismatch' });
  assert.throws(() => evaluate(modern, VERSION), { code: 'benchmark-calendar-mismatch' });
});

test('V1 and V2 queued work resumes on the frozen version with separate rankings', async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-calendar-queue-'));
  const original = createBenchmarkQueue({ directory });
  let reopened;
  t.after(async () => {
    await Promise.all([original.close(), reopened?.close()]);
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const latest = submission(createBunker(CALENDAR_V2, { age: 32848, lifespan: 32850 }), 'new-bunker', VERSION_V2);
  const old = submission(createBunker(null, { age: 88, lifespan: 90 }), 'old-bunker', VERSION);
  assert.throws(() => original.submit({ ...latest, version: VERSION }), { code: 'benchmark-calendar-mismatch' });
  assert.equal(original.get(latest.bunkerId).status, 'missing');
  original.submit(latest);
  original.submit(old);
  await original.close();

  reopened = createBenchmarkQueue({ directory });
  assert.throws(() => reopened.submit({ ...latest, version: VERSION }), { code: 'benchmark-job-conflict' });
  reopened.resume(old.bunkerId);
  reopened.resume(latest.bunkerId);
  const [v1, v2] = await Promise.all([completed(reopened, old.bunkerId), completed(reopened, latest.bunkerId)]);
  assert.equal(v1.version, VERSION);
  assert.equal(v2.version, VERSION_V2);
  assert.equal(v2.checkpointHash, latest.checkpointHash);
  assert.deepEqual(readBenchmarkRanking(directory, VERSION).entries,
    [{ rank: 1, bunkerId: old.bunkerId, survivalTicks: TICKS_PER_DAY }]);
  assert.deepEqual(readBenchmarkRanking(directory, VERSION_V2).entries,
    [{ rank: 1, bunkerId: latest.bunkerId, survivalTicks: TICKS_PER_DAY }]);
  assert.throws(() => reopened.submit({ ...latest, version: VERSION }), { code: 'benchmark-job-conflict' });
});
