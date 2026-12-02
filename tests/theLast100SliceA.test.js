'use strict';

/**
 * Slice A acceptance descriptor. Does not step a world.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const contract = require('../simulation/contract.js');
const sliceA = require('../games/the-last-100/slice-a');
const data = require('../games/the-last-100/slice-a/data/acceptance.json');

const ROOT = path.resolve(__dirname, '..');
const SLICE_DIR = path.join(ROOT, 'games', 'the-last-100', 'slice-a');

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

test('descriptor validates and matches acceptance data', () => {
  const descriptor = sliceA.loadSliceA();
  assert.deepStrictEqual(sliceA.validateSliceA(structuredClone(data)), data);
  assert.strictEqual(descriptor.id, 'the-last-100.slice-a');
  assert.strictEqual(descriptor.schemaVersion, 1);
  assert.strictEqual(descriptor.playable, false);
  assert.strictEqual(descriptor.kernelStepsWorld, false);
  assert.strictEqual(descriptor.contentPack.id, 'the-last-100');
  assert.strictEqual(descriptor.contentPack.path, 'games/the-last-100/content/');
  assert.strictEqual(descriptor.contentPack.referencedAs, 'strings-only');
  assert.strictEqual(Object.isFrozen(descriptor), true);
  assert.strictEqual(Object.isFrozen(sliceA.SLICE_A), true);
  assert.notStrictEqual(descriptor, data);
});

test('tutorial unlock sequence ids are ordered and unique', () => {
  const sequence = sliceA.SLICE_A.tutorial.unlockSequence;
  assert.deepStrictEqual(sequence.map((gate) => gate.id), [
    'stabilize-power',
    'stabilize-water',
    'stabilize-air',
    'stabilize-food',
    'assign-labor',
    'construct-room',
    'teach-novice',
  ]);
  for (let i = 0; i < sequence.length; i += 1) {
    assert.strictEqual(sequence[i].order, i + 1);
    assert.ok(sequence[i].unlocks.length > 0);
  }
  assert.strictEqual(sliceA.SLICE_A.tutorial.gated, true);
  assert.strictEqual(sliceA.SLICE_A.tutorial.thenPlayerChoosesDifficulty, true);
});

test('difficulty profile ids reference content pack names as strings', () => {
  const profiles = sliceA.SLICE_A.difficultyProfiles;
  assert.deepStrictEqual(profiles.map((profile) => profile.id), ['calm', 'standard', 'harsh']);
  for (const profile of profiles) {
    assert.strictEqual(profile.contentPack, 'the-last-100');
    assert.strictEqual(profile.contentPackPath, 'games/the-last-100/content/');
    assert.strictEqual(profile.contentModule, 'difficulty');
    assert.strictEqual(Object.prototype.hasOwnProperty.call(profile, 'startingPressure'), false);
  }
});

test('labor policy is autofill, assign, and jobLock', () => {
  assert.deepStrictEqual(sliceA.LABOR_KEYS.slice(), ['autofill', 'assign', 'jobLock']);
  const labor = sliceA.SLICE_A.labor;
  assert.strictEqual(labor.autofill, true);
  assert.strictEqual(labor.assign, true);
  assert.strictEqual(labor.jobLock, true);
  assert.strictEqual(labor.contentFlags.autofill, 'autoFill');
  assert.strictEqual(labor.contentFlags.assign, 'manualAssign');
  assert.strictEqual(labor.contentFlags.jobLock, 'jobLock');
});

test('time is one hour ticks and twenty-four ticks per day', () => {
  const time = sliceA.SLICE_A.time;
  assert.strictEqual(time.tickDurationHours, 1);
  assert.strictEqual(time.ticksPerDay, 24);
  assert.strictEqual(time.needsResolve, 'daily');
  assert.strictEqual(time.productionAdvances, 'every-tick');
  assert.strictEqual(time.pauseAndOneXDoNotChangeOutcomes, true);
});

test('out-of-scope features are listed and disabled', () => {
  assert.deepStrictEqual(sliceA.OUT_OF_SCOPE.slice(), [
    'trade',
    'refugees',
    'td-levels',
    'speed-2x',
    'speed-5x',
    'leaderboard',
  ]);
  const { outOfScope, inScope, features } = sliceA.SLICE_A;
  for (const feature of sliceA.OUT_OF_SCOPE) {
    assert.ok(outOfScope.includes(feature), feature);
    assert.strictEqual(inScope.includes(feature), false, feature);
  }
  assert.strictEqual(features.trade, false);
  assert.strictEqual(features.refugees, false);
  assert.strictEqual(features.tdLevels, false);
  assert.strictEqual(features.speed2x, false);
  assert.strictEqual(features.speed5x, false);
  assert.strictEqual(features.leaderboard, false);
});

test('planned command envelopes use the contract and do not invent a world', () => {
  const payload = { residentId: 'e1', roomId: 'room.hydroponics' };
  const envelope = sliceA.plannedCommandEnvelope(0, [{ type: 'assign', payload }]);
  assert.strictEqual(envelope.contract, contract.SCHEMA_VERSION);
  assert.strictEqual(envelope.type, contract.MESSAGE_TYPES.COMMAND);
  assert.strictEqual(envelope.tick, 0);
  assert.deepStrictEqual(envelope.commands, [{ type: 'assign', payload }]);
  payload.roomId = 'mutated';
  assert.strictEqual(envelope.commands[0].payload.roomId, 'room.hydroponics');

  const advance = sliceA.plannedCommandEnvelope(3, [{ type: 'advance', payload: { ticks: 1 } }]);
  assert.strictEqual(advance.tick, 3);
  assert.strictEqual(advance.commands[0].type, 'advance');

  const query = sliceA.plannedQueryEnvelope(0, 'snapshot');
  assert.deepStrictEqual(query, { contract: 1, type: 'query', tick: 0, name: 'snapshot' });

  assert.throws(() => sliceA.plannedCommandEnvelope(0, [{ type: 'trade' }]), TypeError);
  assert.throws(() => sliceA.plannedCommandEnvelope(0, [{ type: 'admit-refugee' }]), TypeError);
  assert.throws(() => sliceA.plannedCommandEnvelope(0, [{ type: 'start-td-level' }]), TypeError);
  assert.throws(() => sliceA.plannedCommandEnvelope(0, [{ type: 'set-speed-2x' }]), TypeError);
  assert.throws(() => sliceA.plannedCommandEnvelope(0, [{ type: 'set-speed-5x' }]), TypeError);
  assert.throws(() => sliceA.plannedCommandEnvelope(0, [{ type: 'submit-leaderboard' }]), TypeError);
  assert.throws(() => sliceA.plannedQueryEnvelope(0, 'leaderboard'), TypeError);
});

test('validateSliceA rejects missing labor, bad time, and in-scope trade', () => {
  const copy = structuredClone(data);
  copy.labor.jobLock = false;
  assert.throws(() => sliceA.validateSliceA(copy), /labor\.jobLock/);

  const hours = structuredClone(data);
  hours.time.tickDurationHours = 2;
  assert.throws(() => sliceA.validateSliceA(hours), /tickDurationHours/);

  const days = structuredClone(data);
  days.time.ticksPerDay = 12;
  assert.throws(() => sliceA.validateSliceA(days), /ticksPerDay/);

  const traded = structuredClone(data);
  traded.inScope.push('trade');
  assert.throws(() => sliceA.validateSliceA(traded), /inScope must not include trade/);

  const later = structuredClone(data);
  later.bindsTo['SIM-08B'] = { modules: ['trade'], consumes: ['no'] };
  assert.throws(() => sliceA.validateSliceA(later), /SIM-08B/);
});

test('descriptor sources stay free of kernel, content pack, and host builtins', () => {
  const files = [];
  walk(SLICE_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 2);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes("require('./data/acceptance.json')") || !label.endsWith('descriptor.js'), true, label);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('games/the-last-100/content/'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of contract.KERNEL_FORBIDDEN_BUILTINS) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'games', 'the-last-100', 'SLICE_A.md')), true);
});

test('SIM-03+ bindings are declared and later packages are absent', () => {
  assert.deepStrictEqual(sliceA.BIND_PACKAGES.slice(), [
    'SIM-03',
    'SIM-04',
    'SIM-08',
    'SIM-08A',
    'SIM-09',
  ]);
  const { bindsTo } = sliceA.SLICE_A;
  assert.ok(bindsTo['SIM-03'].consumes.includes('time.ticksPerDay'));
  assert.ok(bindsTo['SIM-04'].consumes.some((item) => item.includes('teach-novice')));
  assert.ok(bindsTo['SIM-08A'].consumes.includes('labor.jobLock'));
  assert.strictEqual(Object.prototype.hasOwnProperty.call(bindsTo, 'SIM-08B'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(bindsTo, 'SIM-08C'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(bindsTo, 'SIM-13'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(bindsTo, 'SIM-14'), false);
});
