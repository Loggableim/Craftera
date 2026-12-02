'use strict';

/**
 * The Last 100 offline survival score.
 * Simulated ticks only. No network. No kernel. Speed is not an input.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const time = require('../games/the-last-100/content/time.json');
const { createSpeedRules } = require('../games/the-last-100/rules/speed');
const {
  ERROR_CODES,
  FORBIDDEN_SCORE_KEYS,
  CANONICAL_FIELDS,
  ScoreError,
  createScoreRules,
} = require('../games/the-last-100/rules/score');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'score');
const MODULE_JS = path.join(RULES_DIR, 'index.js');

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
  return createScoreRules(time);
}

function baseRun(extra) {
  return {
    ticksSurvived: 48,
    seed: 7,
    schemaVersion: 3,
    ...extra,
  };
}

test('score derives survival days from ticks and ignores entitlements', () => {
  const score = rules();
  assert.strictEqual(time.ticksPerDay, 24);
  assert.strictEqual(score.defaultDayLengthTicks, 24);
  assert.strictEqual(score.networkSubmit, false);
  assert.strictEqual(score.fakeBackendSuccess, false);
  assert.strictEqual(score.ranking, 'simulated-survival-duration');

  const recorded = score.scoreFromRun(baseRun());
  assert.strictEqual(recorded.ticksSurvived, 48);
  assert.strictEqual(recorded.dayLengthTicks, 24);
  assert.strictEqual(recorded.survivalDays, 2);
  assert.strictEqual(recorded.rankingKey, 48);
  assert.strictEqual(recorded.seed, 7);
  assert.strictEqual(recorded.schemaVersion, 3);
  assert.ok(typeof recorded.digest === 'string' && recorded.digest.length === 8);

  const speed = createSpeedRules();
  const at1x = score.scoreFromRun(baseRun({
    entitlements: speed.createEntitlements(),
  }));
  const at5x = score.scoreFromRun(baseRun({
    entitlements: speed.selectSpeed(speed.unlock5x(speed.createEntitlements()), 5),
  }));
  assert.strictEqual(at1x.rankingKey, at5x.rankingKey);
  assert.strictEqual(at1x.survivalDays, at5x.survivalDays);
  assert.strictEqual(at1x.digest, at5x.digest);
  assert.strictEqual(speed.wallClockFactor(speed.selectSpeed(
    speed.unlock5x(speed.createEntitlements()),
    5,
  )), 5);
});

test('wall-clock speed is not a score input', () => {
  const score = rules();
  for (const key of FORBIDDEN_SCORE_KEYS) {
    assert.throws(
      () => score.scoreFromRun(baseRun({ [key]: 5 })),
      (error) => error instanceof ScoreError && error.code === ERROR_CODES.SPEED_FORBIDDEN,
      key,
    );
  }
  const source = fs.readFileSync(MODULE_JS, 'utf8');
  assert.doesNotMatch(source, /function scoreFromRun\([^)]*wallClockFactor/);
  assert.deepStrictEqual(CANONICAL_FIELDS.slice(), [
    'schemaVersion',
    'seed',
    'ticksSurvived',
    'dayLengthTicks',
  ]);
});

test('leaderboard payload stays offline with a stub unsigned digest', () => {
  const score = rules();
  const payload = score.buildLeaderboardPayload(baseRun());
  assert.strictEqual(payload.networkSubmit, false);
  assert.strictEqual(payload.submitted, false);
  assert.strictEqual(payload.ranking, 'simulated-survival-duration');
  assert.strictEqual(payload.score.ticksSurvived, 48);
  assert.strictEqual(payload.score.survivalDays, 2);
  assert.strictEqual(payload.canonical, '3|7|48|24');
  assert.strictEqual(payload.digest, score.scoreFromRun(baseRun()).digest);
  assert.strictEqual(payload.signature.stub, true);
  assert.strictEqual(payload.signature.signed, false);
  assert.throws(
    () => score.submit(),
    (error) => error instanceof ScoreError && error.code === ERROR_CODES.NETWORK_FORBIDDEN,
  );
});

test('invalid ticks and missing run fields are rejected', () => {
  const score = rules();
  assert.throws(
    () => score.scoreFromRun(baseRun({ ticksSurvived: -1 })),
    (error) => error instanceof ScoreError && error.code === ERROR_CODES.INVALID_TICKS,
  );
  assert.throws(
    () => score.scoreFromRun(baseRun({ ticksSurvived: 1.5 })),
    (error) => error instanceof ScoreError && error.code === ERROR_CODES.INVALID_TICKS,
  );
  assert.throws(
    () => score.scoreFromRun({ ticksSurvived: 0, schemaVersion: 1 }),
    (error) => error instanceof ScoreError && error.code === ERROR_CODES.INVALID_RUN,
  );
  const zero = score.scoreFromRun(baseRun({ ticksSurvived: 0 }));
  assert.strictEqual(zero.survivalDays, 0);
});

test('score sources stay free of kernel and network builtins', () => {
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
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto', 'https']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
