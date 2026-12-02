'use strict';

/**
 * Slice B headless smoke: dishonest trade and admitted saboteur.
 * Not Slice B complete. Does not import the kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { FORBIDDEN_PREVIEW_KEYS: TRADE_FORBIDDEN } = require('../games/the-last-100/rules/trade');
const { FORBIDDEN_PREVIEW_KEYS: REFUGEE_FORBIDDEN } = require('../games/the-last-100/rules/refugees');
const { runSliceBSmoke } = require('../games/the-last-100/host/slice-b');

const ROOT = path.resolve(__dirname, '..');
const SMOKE_DIR = path.join(ROOT, 'games', 'the-last-100', 'host', 'slice-b');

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

test('Slice B smoke composes dishonest trade and a saboteur without claiming complete', () => {
  const report = runSliceBSmoke();
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.kernelBound, false);
  assert.strictEqual(report.kernelStepsWorld, false);
  assert.strictEqual(report.sliceBComplete, false);
  assert.strictEqual(report.networkSubmit, false);
  assert.strictEqual(report.scenarioId, 'the-last-100.slice-b.smoke');

  assert.strictEqual(report.notInSliceA.trade, true);
  assert.strictEqual(report.notInSliceA.refugees, true);
  assert.strictEqual(report.notInSliceA.sabotage, true);
  assert.strictEqual(report.features.trade, true);
  assert.strictEqual(report.features.refugees, true);
  assert.strictEqual(report.features.sabotage, true);
  assert.strictEqual(report.features.tdLevels, false);
  assert.strictEqual(report.features.networkSubmit, false);
  assert.strictEqual(report.features.leaderboard, false);

  assert.strictEqual(report.trade.honesty, false);
  assert.strictEqual(report.trade.canBetray, true);
  assert.strictEqual(report.trade.betrayed, true);
  assert.ok(report.trade.askingGold >= 1);
  assert.strictEqual(report.gold.spent, report.trade.askingGold);
  assert.strictEqual(report.gold.remaining, report.gold.starting - report.gold.spent);
  assert.strictEqual(report.gold.salaryDebits, 0);

  assert.strictEqual(report.refugees.admitted, true);
  assert.strictEqual(report.refugees.canSabotage, true);
  assert.strictEqual(report.refugees.intentId, 'intent.saboteur');

  assert.strictEqual(report.sabotage.appliedToKernel, false);
  assert.strictEqual(report.sabotage.delayTicks, 24);
  assert.deepStrictEqual(report.sabotage.effects, ['infrastructure-fault', 'edge-broken']);
  assert.strictEqual(report.sabotage.target.kind, 'edge');
  assert.ok(typeof report.sabotage.quote.quote === 'string');
});

test('player previews still hide honesty and intent', () => {
  const report = runSliceBSmoke();
  const tradeShown = report.trade.preview;
  const encodedTrade = JSON.stringify(tradeShown);
  for (const key of TRADE_FORBIDDEN) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(tradeShown, key), false, key);
    assert.strictEqual(encodedTrade.includes(key), false, key);
  }

  const refugeeShown = report.refugees.preview;
  const encodedRefugee = JSON.stringify(refugeeShown);
  for (const key of REFUGEE_FORBIDDEN) {
    assert.strictEqual(Object.prototype.hasOwnProperty.call(refugeeShown, key), false, key);
    assert.strictEqual(encodedRefugee.includes(key), false, key);
  }
  assert.strictEqual(encodedRefugee.includes('intent.saboteur'), false);
  assert.ok(refugeeShown.interviewSentences.length >= 1);
  assert.ok(refugeeShown.interviewSentences.length <= 2);
});

test('Slice B smoke sources stay free of the kernel', () => {
  const files = [];
  walk(SMOKE_DIR, (file) => {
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
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(SMOKE_DIR, 'STATUS.md')), true);
  const status = fs.readFileSync(path.join(SMOKE_DIR, 'STATUS.md'), 'utf8');
  assert.match(status, /not complete/i);
  assert.doesNotMatch(status, /Slice B is complete/i);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
