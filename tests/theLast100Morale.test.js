'use strict';

/**
 * The Last 100 morale / wellbeing stubs.
 * Mood meter and event tags only. No kernel. Not clinical.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  ERROR_CODES,
  MoraleError,
  createMoraleRules,
} = require('../games/the-last-100/rules/morale');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'morale');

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
  return createMoraleRules();
}

test('morale is not Slice A, is optional, and is not clinical', () => {
  const morale = rules();
  assert.strictEqual(morale.notInSliceA, true);
  assert.strictEqual(morale.includedInSliceA, false);
  assert.strictEqual(morale.optionalSlice, true);
  assert.strictEqual(morale.appliedToKernel, false);
  assert.strictEqual(morale.clinicalPsychology, false);
  assert.strictEqual(morale.startingMood, 50);
  assert.deepStrictEqual(morale.eventIds, ['overwork', 'feast', 'raid-scare']);
  assert.deepStrictEqual(morale.bandIds, ['crushed', 'strained', 'steady', 'hopeful', 'buoyant']);
  assert.throws(
    () => createMoraleRules({ includedInSliceA: true }),
    (error) => error instanceof MoraleError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
});

test('createWard starts steady; applyEvent tags move bands', () => {
  const morale = rules();
  let ward = morale.createWard();
  assert.strictEqual(ward.mood, 50);
  assert.strictEqual(ward.bandId, 'steady');
  assert.ok(ward.tags.includes('morale.steady'));
  assert.strictEqual(ward.appliedToKernel, false);

  ward = morale.applyEvent(ward, { eventId: 'overwork' });
  assert.strictEqual(ward.mood, 35);
  assert.strictEqual(ward.bandId, 'strained');
  assert.strictEqual(ward.events[0].type, 'morale-band-changed');
  assert.ok(ward.events[0].tags.includes('morale.overwork'));
  assert.strictEqual(ward.events[0].appliedToKernel, false);

  ward = morale.applyEvent(ward, 'feast');
  assert.strictEqual(ward.mood, 55);
  assert.strictEqual(ward.bandId, 'steady');
  assert.ok(ward.events[0].tags.includes('morale.feast'));

  ward = morale.applyEvent(ward, { eventId: 'raid-scare' });
  assert.strictEqual(ward.mood, 30);
  assert.strictEqual(ward.bandId, 'strained');
  assert.ok(ward.events[0].tags.includes('morale.raid-scare'));

  const now = morale.currentMood(ward);
  assert.strictEqual(now.bandId, 'strained');
  assert.ok(now.tags.includes('morale.strained'));
  assert.strictEqual(now.appliedToKernel, false);
});

test('mood clamps at the edges and unknown events are typed errors', () => {
  const morale = rules();
  let ward = morale.createWard({ mood: 10 });
  assert.strictEqual(ward.bandId, 'crushed');
  ward = morale.applyEvent(ward, { eventId: 'raid-scare' });
  assert.strictEqual(ward.mood, 0);
  assert.strictEqual(ward.bandId, 'crushed');

  ward = morale.createWard({ mood: 90 });
  assert.strictEqual(ward.bandId, 'buoyant');
  ward = morale.applyEvent(ward, { eventId: 'feast' });
  assert.strictEqual(ward.mood, 100);
  assert.ok(morale.eventOf('overwork').tags.includes('morale.overwork'));

  assert.throws(
    () => morale.createWard({ mood: -1 }),
    (error) => error instanceof MoraleError && error.code === ERROR_CODES.INVALID_MOOD,
  );
  assert.throws(
    () => morale.applyEvent(morale.createWard(), { eventId: 'party' }),
    (error) => error instanceof MoraleError && error.code === ERROR_CODES.UNKNOWN_EVENT,
  );
});

test('morale sources stay free of kernel and host builtins', () => {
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
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
