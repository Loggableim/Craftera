'use strict';

/**
 * The Last 100 tutorial gates and difficulty profiles.
 * Ordered unlocks; pressure applies after tutorial. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const tutorial = require('../games/the-last-100/content/tutorial.json');
const difficulty = require('../games/the-last-100/content/difficulty.json');
const {
  ERROR_CODES,
  ProgressionError,
  createProgressionRules,
} = require('../games/the-last-100/rules/progression');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'progression');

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
  return createProgressionRules({ tutorial, difficulty });
}

function finishTutorial(progression, run) {
  let current = run;
  for (const gateId of progression.gateIds) {
    if (current.completedGateIds.includes(gateId)) continue;
    current = progression.completeGate(current, gateId);
  }
  return current;
}

test('gates complete in order and accumulate unlocks', () => {
  const progression = rules();
  let run = progression.createRun();
  assert.strictEqual(run.tutorialPhase, true);
  assert.strictEqual(run.tutorialComplete, false);
  assert.strictEqual(progression.nextGateId(run), 'stabilize-power');
  assert.strictEqual(progression.isUnlocked(run, 'room.generator'), false);

  run = progression.completeGate(run, 'stabilize-power');
  assert.strictEqual(progression.isUnlocked(run, 'room.generator'), true);
  assert.strictEqual(progression.isUnlocked(run, 'system.power-network'), true);
  assert.strictEqual(progression.nextGateId(run), 'stabilize-water');
  assert.strictEqual(run.events[0].type, 'unlock-gate-completed');

  run = finishTutorial(progression, run);
  assert.strictEqual(run.tutorialComplete, true);
  assert.strictEqual(run.tutorialPhase, false);
  assert.strictEqual(progression.nextGateId(run), null);
  assert.ok(progression.isUnlocked(run, 'room.classroom'));
  assert.ok(progression.isUnlocked(run, 'system.teaching'));
  assert.deepStrictEqual(progression.gateIds, [
    'stabilize-power',
    'stabilize-water',
    'stabilize-air',
    'stabilize-food',
    'assign-labor',
    'construct-room',
    'teach-novice',
  ]);
});

test('cannot skip gates or complete the same gate twice', () => {
  const progression = rules();
  const run = progression.createRun();
  assert.throws(
    () => progression.completeGate(run, 'stabilize-water'),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.CANNOT_SKIP,
  );
  assert.throws(
    () => progression.completeGate(run, 'teach-novice'),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.CANNOT_SKIP,
  );
  const first = progression.completeGate(run, 'stabilize-power');
  assert.throws(
    () => progression.completeGate(first, 'stabilize-power'),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.ALREADY_COMPLETE,
  );
  assert.throws(
    () => progression.completeGate(run, 'gate.missing'),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.UNKNOWN_GATE,
  );
});

test('setDifficulty applies pack multipliers including 1.0 stubs after tutorial', () => {
  const progression = rules();
  const fresh = progression.createRun();
  assert.throws(
    () => progression.setDifficulty(fresh, 'standard'),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.TUTORIAL_INCOMPLETE,
  );
  assert.throws(
    () => progression.startingPressure(fresh),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.TUTORIAL_INCOMPLETE,
  );

  const done = finishTutorial(progression, fresh);
  assert.throws(
    () => progression.startingPressure(done),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.DIFFICULTY_NOT_SET,
  );

  const standard = progression.setDifficulty(done, 'standard');
  assert.strictEqual(standard.difficultyId, 'standard');
  assert.strictEqual(standard.startingPressure.resourceStockMultiplier, 1.0);
  assert.strictEqual(standard.startingPressure.faultRateMultiplier, 1.0);
  assert.strictEqual(standard.startingPressure.needDrainMultiplier, 1.0);
  assert.strictEqual(standard.startingPressure.applied, true);
  assert.strictEqual(progression.scaleStock(standard, 100), 100);
  assert.strictEqual(progression.scaleFaultRate(standard, 10), 10);
  assert.strictEqual(progression.scaleNeedDrain(standard, 8), 8);

  const calm = progression.setDifficulty(done, 'calm');
  assert.strictEqual(calm.startingPressure.resourceStockMultiplier, 1.35);
  assert.strictEqual(progression.scaleStock(calm, 100), 100 * 1.35);

  const harsh = progression.setDifficulty(done, 'harsh');
  assert.strictEqual(harsh.startingPressure.faultRateMultiplier, 1.4);
  assert.strictEqual(harsh.startingPressure.needDrainMultiplier, 1.2);
  assert.strictEqual(progression.scaleFaultRate(harsh, 10), 10 * 1.4);
  assert.strictEqual(harsh.events[0].type, 'difficulty-profile-set');
});

test('unknown difficulty is rejected', () => {
  const progression = rules();
  const done = finishTutorial(progression, progression.createRun());
  assert.throws(
    () => progression.setDifficulty(done, 'nightmare'),
    (error) => error instanceof ProgressionError && error.code === ERROR_CODES.UNKNOWN_PROFILE,
  );
});

test('progression sources stay free of kernel and host builtins', () => {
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
});
