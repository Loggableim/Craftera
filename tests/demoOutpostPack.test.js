'use strict';

/**
 * Loader checks for the Ridge Watch smoke pack and independent validation
 * of the Alpine Watch smoke pack. Does not tick a world or claim a second product.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { validateGenericPack } = require('../content-tools/validatePack.js');
const { validatePack: validateDemo } = require('../games/demo-outpost/content/validatePack.js');
const { validatePack: validateAlpine } = require('../games/demo-alpine/content/validatePack.js');

const ROOT = path.resolve(__dirname, '..');
const DEMO = path.join(ROOT, 'games', 'demo-outpost', 'content');
const ALPINE = path.join(ROOT, 'games', 'demo-alpine', 'content');

function readJson(dir, rel) {
  return JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8'));
}

function loadPack(dir) {
  const manifest = readJson(dir, 'manifest.json');
  const modules = {};
  for (const [name, rel] of Object.entries(manifest.modules)) {
    modules[name] = readJson(dir, rel);
  }
  return { manifest, modules };
}

test('demo outpost files exist and parse as JSON', () => {
  const required = [
    'manifest.json',
    'time.json',
    'rooms.json',
    'resources.json',
    'validatePack.js',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(DEMO, rel)), rel);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'games', 'demo-outpost', 'STATUS.md')));
  const pack = loadPack(DEMO);
  assert.strictEqual(pack.manifest.id, 'demo-outpost');
  assert.strictEqual(Object.keys(pack.modules).length, 3);
});

test('generic validator and demo validator accept Ridge Watch', () => {
  const pack = loadPack(DEMO);
  const generic = validateGenericPack(pack, {
    requiredModules: ['time', 'rooms', 'resources'],
  });
  assert.strictEqual(generic.ok, true);
  assert.strictEqual(generic.id, 'demo-outpost');
  const demo = validateDemo(pack);
  assert.strictEqual(demo.ok, true);
  assert.strictEqual(demo.id, 'demo-outpost');
});

test('both packs validate independently with their own validators', () => {
  const alpine = loadPack(ALPINE);
  const demo = loadPack(DEMO);
  assert.doesNotThrow(() => validateAlpine(alpine));
  assert.doesNotThrow(() => validateDemo(demo));
  assert.notStrictEqual(alpine.manifest.id, demo.manifest.id);
  assert.strictEqual(alpine.manifest.id, 'demo-alpine');
  assert.strictEqual(demo.manifest.id, 'demo-outpost');

  const alpineRooms = new Set(alpine.modules.rooms.rooms.map((room) => room.id));
  const demoRooms = new Set(demo.modules.rooms.rooms.map((room) => room.id));
  for (const id of demoRooms) {
    assert.ok(!alpineRooms.has(id), id);
  }

  assert.strictEqual(alpine.modules.time.tickDurationMinutes, 30);
  assert.strictEqual(alpine.modules.time.ticksPerDay, 48);
  assert.strictEqual(demo.modules.time.tickDurationMinutes, 30);
  assert.strictEqual(demo.modules.time.ticksPerDay, 48);

  assert.throws(() => validateDemo(alpine), /demo-outpost/);
  assert.throws(() => validateAlpine(demo), /demo-alpine/);
});

test('Ridge Watch has no bunker, Gold, refugee, or TD lore', () => {
  const pack = loadPack(DEMO);
  const joined = JSON.stringify(pack);
  assert.doesNotMatch(joined, /bunker|refugee|turret|tower-defense|hydroponics|gold/i);
  assert.strictEqual(pack.manifest.product, false);
  assert.strictEqual(pack.manifest.purpose, 'smoke-scenario');
  assert.ok(!pack.manifest.modules.refugees);
  assert.ok(!pack.manifest.modules.towerDefense);
  const resourceIds = pack.modules.resources.resources.map((item) => item.id);
  assert.deepStrictEqual(resourceIds, ['rations', 'water', 'charge', 'scrap']);
});

test('STATUS.md states smoke scenario not a product', () => {
  const status = fs.readFileSync(
    path.join(ROOT, 'games', 'demo-outpost', 'STATUS.md'),
    'utf8',
  );
  assert.match(status, /smoke scenario, not a product/i);
  assert.match(status, /Playable: no/i);
  assert.match(status, /SIM-09 \*\*prep\*\*/i);
  assert.match(status, /not SIM-09 complete/i);
  assert.doesNotMatch(status, /SIM-09 is complete/i);
});

test('generic validator rejects missing modules and empty rooms', () => {
  const pack = loadPack(DEMO);
  delete pack.modules.rooms;
  assert.throws(() => validateGenericPack(pack), /modules\.rooms/);

  const empty = loadPack(DEMO);
  empty.modules.rooms.rooms = [];
  assert.throws(() => validateGenericPack(empty), /must not be empty/);

  const dup = loadPack(DEMO);
  dup.modules.rooms.rooms.push({ ...dup.modules.rooms.rooms[0] });
  assert.throws(() => validateGenericPack(dup), /duplicate id/);
});

test('demo validator rejects hour-tick drift, product claims, and Gold', () => {
  const hours = loadPack(DEMO);
  hours.modules.time.tickDurationHours = 1;
  assert.throws(() => validateDemo(hours), /hour ticks/);

  const product = loadPack(DEMO);
  product.manifest.product = true;
  assert.throws(() => validateDemo(product), /not a product/);

  const gold = loadPack(DEMO);
  gold.modules.resources.resources.push({ id: 'gold', group: 'material' });
  assert.throws(() => validateDemo(gold), /gold/);
});

test('generic validator is not in the kernel and encodes no pack grill', () => {
  const tool = fs.readFileSync(
    path.join(ROOT, 'content-tools', 'validatePack.js'),
    'utf8',
  );
  assert.doesNotMatch(tool, /pump-controller|bunker-sim-only|jobLock/);
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'simulation', 'kernel', 'content')), false);
  const kernelIndex = path.join(ROOT, 'simulation', 'kernel', 'index.js');
  if (fs.existsSync(kernelIndex)) {
    const text = fs.readFileSync(kernelIndex, 'utf8');
    assert.doesNotMatch(text, /content-tools|demo-outpost/);
  }
});
