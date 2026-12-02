'use strict';

/**
 * The Last 100 dynamic-difficulty stubs.
 * Tick-derived pressure. Modifier tags only. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const time = require('../games/the-last-100/content/time.json');
const difficulty = require('../games/the-last-100/content/difficulty.json');
const {
  ERROR_CODES,
  ATTRACTION_WEIGHTS,
  DynamicDifficultyError,
  attractionOf,
  createDynamicDifficultyRules,
} = require('../games/the-last-100/rules/dynamic-difficulty');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'dynamic-difficulty');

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
  return createDynamicDifficultyRules({
    ticksPerDay: time.ticksPerDay,
    tickDurationHours: time.tickDurationHours,
    appliesAfterTutorial: difficulty.appliesAfterTutorial,
    profiles: difficulty.profiles,
  });
}

test('dynamic difficulty is not Slice A and is post-tutorial', () => {
  assert.strictEqual(time.tickDurationHours, 1);
  assert.strictEqual(time.ticksPerDay, 24);
  assert.strictEqual(difficulty.appliesAfterTutorial, true);
  const difficultyRules = rules();
  assert.strictEqual(difficultyRules.notInSliceA, true);
  assert.strictEqual(difficultyRules.includedInSliceA, false);
  assert.strictEqual(difficultyRules.optionalSlice, true);
  assert.strictEqual(difficultyRules.appliedToKernel, false);
  assert.strictEqual(difficultyRules.postTutorial, true);
  assert.strictEqual(difficultyRules.bunkerStrength, true);
  assert.strictEqual(difficultyRules.recoveryWindows, false);
  assert.strictEqual(difficultyRules.ticksPerDay, 24);
  assert.strictEqual(difficultyRules.tickDurationHours, 1);
  assert.deepStrictEqual(difficultyRules.profileIds, ['calm', 'standard', 'harsh']);
  assert.deepStrictEqual(difficultyRules.bandIds, ['quiet', 'watch', 'elevated', 'critical']);
  assert.ok(difficultyRules.modifierKinds.includes('raidFrequency'));
  assert.ok(difficultyRules.modifierKinds.includes('resourceDrain'));
  assert.throws(
    () => createDynamicDifficultyRules({ includedInSliceA: true }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
  assert.throws(
    () => createDynamicDifficultyRules({ appliesAfterTutorial: false }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.INVALID_TABLE,
  );
  assert.throws(
    () => createDynamicDifficultyRules({ profiles: [{ id: 'calm', curve: { base: 0.1, slopePerDay: 0.01, ceiling: 0.5 } }] }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.INVALID_TABLE,
  );
});

test('calm, standard, and harsh seed different rising curves', () => {
  const difficultyRules = rules();
  const calmCurve = difficultyRules.curveOf('calm');
  const standardCurve = difficultyRules.curveOf('standard');
  const harshCurve = difficultyRules.curveOf('harsh');
  assert.ok(calmCurve.slopePerDay < standardCurve.slopePerDay);
  assert.ok(standardCurve.slopePerDay < harshCurve.slopePerDay);
  assert.ok(calmCurve.ceiling < standardCurve.ceiling);
  assert.ok(standardCurve.ceiling < harshCurve.ceiling);

  const calm = difficultyRules.createPressure({ profileId: 'calm', postTutorial: true });
  const standard = difficultyRules.createPressure({ profileId: 'standard', postTutorial: true });
  const harsh = difficultyRules.createPressure({ profileId: 'harsh', postTutorial: true });
  assert.strictEqual(calm.tick, 0);
  assert.strictEqual(calm.day, 0);
  assert.ok(calm.pressure < standard.pressure);
  assert.ok(standard.pressure < harsh.pressure);
  assert.strictEqual(calm.bandId, 'quiet');
  assert.strictEqual(harsh.bandId, 'watch');

  const laterCalm = difficultyRules.advancePressure(calm, { ticks: 24 * 40 });
  const laterStandard = difficultyRules.advancePressure(standard, { ticks: 24 * 40 });
  const laterHarsh = difficultyRules.advancePressure(harsh, { ticks: 24 * 40 });
  assert.strictEqual(laterCalm.tick, 24 * 40);
  assert.strictEqual(laterCalm.day, 40);
  assert.ok(laterCalm.pressure > calm.pressure);
  assert.ok(laterStandard.pressure > laterCalm.pressure);
  assert.ok(laterHarsh.pressure >= laterStandard.pressure);
  assert.strictEqual(laterCalm.bandId, 'elevated');
  assert.strictEqual(laterStandard.bandId, 'critical');
  assert.strictEqual(laterHarsh.bandId, 'critical');
  assert.ok(laterHarsh.pressure <= harshCurve.ceiling);

  const mid = difficultyRules.advancePressure(standard, { ticks: 12 });
  assert.strictEqual(mid.day, 0);
  assert.ok(mid.pressure > standard.pressure);
});

test('modifier tags stay off the kernel and tutorial-incomplete is an error', () => {
  const difficultyRules = rules();
  let pressure = difficultyRules.createPressure({ profileId: 'standard', postTutorial: true });
  const start = difficultyRules.currentPressure(pressure);
  assert.strictEqual(start.appliedToKernel, false);
  assert.strictEqual(start.modifiers.raidFrequency, 'raid-frequency.quiet');
  assert.strictEqual(start.modifiers.resourceDrain, 'resource-drain.quiet');
  assert.ok(start.tags.includes('raid-frequency.quiet'));
  assert.ok(start.tags.includes('resource-drain.quiet'));
  assert.ok(start.tags.includes('fault-rate.quiet'));
  assert.ok(start.tags.includes('sabotage-risk.quiet'));
  assert.ok(start.tags.includes('disease-pressure.quiet'));

  pressure = difficultyRules.advancePressure(pressure, { ticks: 24 * 40 });
  const now = difficultyRules.currentModifiers(pressure);
  assert.strictEqual(now.appliedToKernel, false);
  assert.strictEqual(now.bandId, 'critical');
  assert.strictEqual(now.modifiers.raidFrequency, 'raid-frequency.critical');
  assert.strictEqual(now.modifiers.resourceDrain, 'resource-drain.critical');
  assert.ok(now.tags.includes('raid-frequency.critical'));
  assert.strictEqual(pressure.events[0].appliedToKernel, false);
  assert.strictEqual(pressure.events[0].type, 'pressure-advanced');

  const switched = difficultyRules.setProfile(pressure, 'calm');
  assert.strictEqual(switched.profileId, 'calm');
  assert.ok(switched.pressure < pressure.pressure);
  assert.strictEqual(switched.events[0].appliedToKernel, false);

  assert.throws(
    () => difficultyRules.createPressure({ profileId: 'standard', postTutorial: false }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.TUTORIAL_INCOMPLETE,
  );
  assert.throws(
    () => difficultyRules.createPressure({ profileId: 'standard' }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.TUTORIAL_INCOMPLETE,
  );
  assert.throws(
    () => difficultyRules.currentPressure({ tick: 0, profileId: 'standard', postTutorial: false }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.TUTORIAL_INCOMPLETE,
  );
  assert.throws(
    () => difficultyRules.advancePressure(pressure, { ticks: 0 }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.INVALID_TICKS,
  );
  assert.throws(
    () => difficultyRules.curveOf('brutal'),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.UNKNOWN_PROFILE,
  );
  assert.throws(
    () => difficultyRules.createPressure({ profileId: 'brutal', postTutorial: true }),
    (error) => error instanceof DynamicDifficultyError && error.code === ERROR_CODES.UNKNOWN_PROFILE,
  );
});

test('bunker attraction raises pressure beyond time-only curves', () => {
  const difficultyRules = rules();
  const small = attractionOf({
    population: 4,
    capacity: 100,
    builtRoomCount: 4,
    gold: 20,
  });
  assert.ok(small < 0.12);
  assert.ok(small > 0);

  const strong = attractionOf({
    population: 95,
    capacity: 100,
    builtRoomCount: 14,
    gold: 180,
  });
  assert.ok(strong > 0.4);
  assert.ok(strong <= ATTRACTION_WEIGHTS.populationMax
    + ATTRACTION_WEIGHTS.builtRoomsMax
    + ATTRACTION_WEIGHTS.goldMax);

  const timeOnly = difficultyRules.createPressure({
    profileId: 'standard',
    postTutorial: true,
    tick: 0,
  });
  assert.strictEqual(timeOnly.tick, 0);
  assert.strictEqual(timeOnly.attraction, 0);
  assert.strictEqual(timeOnly.pressure, timeOnly.timePressure);
  assert.strictEqual(timeOnly.bandId, 'quiet');

  const quietBunker = difficultyRules.currentPressure(timeOnly, {
    population: 4,
    capacity: 100,
    builtRoomCount: 1,
    gold: 0,
  });
  assert.ok(quietBunker.attraction < 0.05);
  assert.strictEqual(quietBunker.bandId, 'quiet');
  assert.ok(quietBunker.pressure > timeOnly.pressure);

  const loudBunker = difficultyRules.currentPressure(timeOnly, {
    population: 95,
    capacity: 100,
    builtRoomCount: 16,
    gold: 400,
  });
  assert.ok(loudBunker.attraction > quietBunker.attraction);
  assert.ok(loudBunker.pressure > quietBunker.pressure);
  assert.ok(['elevated', 'critical'].includes(loudBunker.bandId));
  assert.strictEqual(loudBunker.appliedToKernel, false);
  assert.strictEqual(loudBunker.modifiers.raidFrequency, `raid-frequency.${loudBunker.bandId}`);

  const advanced = difficultyRules.advancePressure(timeOnly, {
    ticks: 1,
    population: 95,
    capacity: 100,
    builtRoomCount: 16,
    gold: 400,
  });
  assert.strictEqual(advanced.tick, 1);
  assert.ok(advanced.attraction > 0.4);
  assert.ok(advanced.pressure > timeOnly.pressure);
  assert.strictEqual(advanced.events[0].attraction, advanced.attraction);

  const viaScore = difficultyRules.currentPressure(timeOnly, { attraction: 0.5 });
  assert.strictEqual(viaScore.attraction, 0.5);
  assert.ok(viaScore.pressure >= 0.5);
});

test('dynamic difficulty sources stay free of kernel and host builtins', () => {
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
