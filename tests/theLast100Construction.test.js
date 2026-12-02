'use strict';

/**
 * The Last 100 construction rules.
 * Hydroponics build: labor + materials + time from the pack. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const rooms = require('../games/the-last-100/content/rooms.json');
const resources = require('../games/the-last-100/content/resources.json');
const {
  ERROR_CODES,
  BUILD_STATUS,
  ConstructionError,
  createConstructionRules,
} = require('../games/the-last-100/rules/construction');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'construction');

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

function rules() {
  return createConstructionRules({ rooms, resources });
}

function hydroBag(extra) {
  return { metal: 8, sand: 6, 'construction-material': 10, ...extra };
}

test('Slice A hydroponics build debit materials, advances labor hours, and completes', () => {
  const construction = rules();
  assert.strictEqual(construction.productionChainsImplemented, false);
  const cost = construction.buildCost('room.hydroponics');
  assert.strictEqual(cost.laborHours, 40);
  assert.deepStrictEqual(cost.materials, {
    metal: 8,
    sand: 6,
    'construction-material': 10,
  });

  const bag = hydroBag({ metal: 9 });
  let site = construction.createSite({ unlockedIds: ['room.hydroponics'] });
  const started = construction.startBuild(site, { roomId: 'room.hydroponics' }, bag);
  assert.strictEqual(bag.metal, 9);
  assert.strictEqual(started.materials.metal, 1);
  assert.strictEqual(started.materials.sand, 0);
  assert.strictEqual(started.site.builds[0].status, BUILD_STATUS.IN_PROGRESS);
  assert.strictEqual(started.site.events[0].type, 'build-started');

  site = construction.advanceBuild(started.site, { buildId: 'build.1', hours: 16 });
  assert.strictEqual(site.builds[0].laborHoursApplied, 16);
  assert.strictEqual(site.builds[0].status, BUILD_STATUS.IN_PROGRESS);

  site = construction.advanceBuild(site, { buildId: 'build.1', hours: 40 });
  assert.strictEqual(site.builds[0].laborHoursApplied, 40);
  assert.strictEqual(site.builds[0].status, BUILD_STATUS.READY);

  site = construction.completeBuild(site, { buildId: 'build.1' });
  assert.strictEqual(site.builds[0].status, BUILD_STATUS.COMPLETE);
  assert.deepStrictEqual(site.completedRoomIds, ['room.hydroponics']);
  assert.strictEqual(site.events[0].type, 'build-completed');
});

test('rejects unknown rooms, missing unlock, and later-slice rooms', () => {
  const construction = rules();
  const site = construction.createSite({ unlockedIds: ['room.hydroponics'] });
  const bag = hydroBag();
  assert.throws(
    () => construction.startBuild(site, { roomId: 'room.nope' }, bag),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.UNKNOWN_ROOM,
  );
  assert.throws(
    () => construction.startBuild(construction.createSite({ unlockedIds: [] }), {
      roomId: 'room.hydroponics',
    }, bag),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.UNLOCK_MISSING,
  );
  assert.throws(
    () => construction.startBuild(site, { roomId: 'room.trade-reception' }, bag),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.ROOM_NOT_IN_SLICE,
  );
});

test('insufficient materials are rejected atomically', () => {
  const construction = rules();
  const site = construction.createSite({ unlockedIds: ['room.hydroponics'] });
  const bag = { metal: 7, sand: 6, 'construction-material': 10 };
  assert.throws(
    () => construction.startBuild(site, { roomId: 'room.hydroponics' }, bag),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.INSUFFICIENT_MATERIALS,
  );
  assert.strictEqual(bag.metal, 7);
  assert.strictEqual(site.builds.length, 0);
});

test('invalid state transitions are rejected', () => {
  const construction = rules();
  const started = construction.startBuild(
    construction.createSite({ unlockedIds: ['room.hydroponics'] }),
    { roomId: 'room.hydroponics' },
    hydroBag(),
  );
  assert.throws(
    () => construction.completeBuild(started.site, { buildId: 'build.1' }),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.NOT_READY,
  );
  assert.throws(
    () => construction.advanceBuild(started.site, { buildId: 'build.missing', hours: 1 }),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.UNKNOWN_BUILD,
  );
  assert.throws(
    () => construction.startBuild(started.site, { roomId: 'room.hydroponics' }, hydroBag()),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.ALREADY_IN_PROGRESS,
  );

  let site = construction.advanceBuild(started.site, { buildId: 'build.1', hours: 40 });
  site = construction.completeBuild(site, { buildId: 'build.1' });
  assert.throws(
    () => construction.advanceBuild(site, { buildId: 'build.1', hours: 1 }),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.BUILD_COMPLETE,
  );
  assert.throws(
    () => construction.startBuild(site, { roomId: 'room.hydroponics' }, hydroBag()),
    (error) => error instanceof ConstructionError && error.code === ERROR_CODES.ALREADY_BUILT,
  );
});

test('construction sources stay free of kernel and host builtins', () => {
  const files = [];
  walk(RULES_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 1);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('godot'), false, label);
    assert.strictEqual(source.includes('rules/progression'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
});
