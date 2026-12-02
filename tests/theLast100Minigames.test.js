'use strict';

/**
 * Host minigame rewards. Stocks change. Survival score does not.
 * Not a playable UI. No kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { createScoreRules } = require('../games/the-last-100/rules/score');
const {
  MinigameHostError,
  SCORE_INPUT_KEYS,
  SCAVENGE_TABLE,
  scoreInputsFromRun,
  applyMinigameResult,
} = require('../games/the-last-100/host/minigames');

const ROOT = path.resolve(__dirname, '..');
const HOST_DIR = path.join(ROOT, 'games', 'the-last-100', 'host', 'minigames');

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

function expectCode(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof MinigameHostError);
    assert.strictEqual(err.code, code);
    return true;
  });
}

function survivalRun(extra) {
  return {
    ticksSurvived: 48,
    seed: 7,
    schemaVersion: 3,
    ...extra,
  };
}

test('scavenge score credits stocks and stays unplayable', () => {
  assert.strictEqual(SCAVENGE_TABLE.id, 'minigame.scavenge');
  assert.strictEqual(SCAVENGE_TABLE.playable, false);
  assert.strictEqual(SCAVENGE_TABLE.leaderboardSafe, true);

  const low = applyMinigameResult({
    ledger: { gold: 80 },
    resources: { metal: 1 },
    result: { minigameId: 'minigame.scavenge', score: 10 },
  });
  assert.strictEqual(low.playable, false);
  assert.strictEqual(low.godot, false);
  assert.strictEqual(low.product, false);
  assert.strictEqual(low.leaderboardSafe, true);
  assert.deepStrictEqual(low.rewards, { 'spare-parts': 1 });
  assert.strictEqual(low.resources['spare-parts'], 1);
  assert.strictEqual(low.resources.metal, 1);
  assert.strictEqual(low.ledger.gold, 80);

  const high = applyMinigameResult({
    ledger: { gold: 80 },
    resources: {},
    result: { minigameId: 'minigame.scavenge', score: 90 },
  });
  assert.strictEqual(high.rewards.gold, 5);
  assert.strictEqual(high.ledger.gold, 85);
  assert.strictEqual(high.resources['spare-parts'], 4);
  assert.strictEqual(high.resources.metal, 3);
  assert.strictEqual(high.resources.food, 2);
});

test('leaderboard-safe rewards are excluded from scoreFromRun inputs', () => {
  const score = createScoreRules();
  const run = survivalRun({
    minigameScore: 90,
    rewards: { gold: 5, metal: 3 },
    ledger: { gold: 85 },
  });
  const applied = applyMinigameResult({
    ledger: { gold: 80 },
    resources: {},
    result: { minigameId: 'minigame.scavenge', score: 90 },
    run,
  });

  assert.deepStrictEqual(Object.keys(applied.scoreInputs).sort(), [
    'schemaVersion',
    'seed',
    'ticksSurvived',
  ]);
  assert.strictEqual(Object.hasOwn(applied.scoreInputs, 'minigameScore'), false);
  assert.strictEqual(Object.hasOwn(applied.scoreInputs, 'rewards'), false);
  assert.strictEqual(Object.hasOwn(applied.scoreInputs, 'ledger'), false);
  assert.deepStrictEqual(SCORE_INPUT_KEYS.slice(), [
    'schemaVersion',
    'seed',
    'ticksSurvived',
    'dayLengthTicks',
  ]);

  const stripped = scoreInputsFromRun(run);
  const baseline = score.scoreFromRun(survivalRun());
  const fromAdapter = score.scoreFromRun(applied.scoreInputs);
  assert.strictEqual(fromAdapter.digest, baseline.digest);
  assert.strictEqual(fromAdapter.rankingKey, baseline.rankingKey);
  assert.strictEqual(score.scoreFromRun(stripped).digest, baseline.digest);
  assert.notStrictEqual(applied.ledger.gold, 80);
});

test('unknown games and bad scores fail; sources stay off the kernel', () => {
  expectCode(() => applyMinigameResult({
    result: { minigameId: 'minigame.unknown', score: 10 },
  }), 'unknown-minigame');
  expectCode(() => applyMinigameResult({
    result: { minigameId: 'minigame.scavenge', score: 101 },
  }), 'invalid-score');
  expectCode(() => applyMinigameResult({
    result: { minigameId: 'minigame.scavenge', score: -1 },
  }), 'invalid-score');

  const files = [];
  walk(HOST_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 1);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
  }
  const status = fs.readFileSync(path.join(HOST_DIR, 'STATUS.md'), 'utf8');
  assert.match(status, /Not a playable UI/i);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
