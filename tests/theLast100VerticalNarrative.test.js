'use strict';

/**
 * Vertical narrative: intro, Slice A kernel, attack interstitial, HUD projection.
 * Not Godot-playable. Keep the chain short.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { runVerticalNarrative } = require('../games/the-last-100/host/vertical');

const ROOT = path.resolve(__dirname, '..');
const HOST_DIR = path.join(ROOT, 'games', 'the-last-100', 'host', 'vertical');

test('vertical narrative chains intro, Slice A, attack, and presentation', () => {
  const report = runVerticalNarrative({ seed: 1 });
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.kernelBound, true);
  assert.strictEqual(report.scenarioId, 'the-last-100.vertical-narrative');
  assert.strictEqual(report.seed, 1);

  assert.strictEqual(report.intro.playable, false);
  assert.strictEqual(report.intro.kernelStepsWorld, false);
  assert.strictEqual(report.intro.crew.templateId, 'crew.shape.mixed');
  assert.strictEqual(report.intro.crew.size, report.sliceA.crew.size);

  assert.strictEqual(report.sliceA.playable, false);
  assert.strictEqual(report.sliceA.godot, false);
  assert.strictEqual(report.sliceA.kernelBound, true);
  assert.strictEqual(report.sliceA.scenarioId, 'the-last-100.slice-a');
  assert.strictEqual(report.sliceA.seed, 1);

  assert.strictEqual(report.attack.playable, false);
  assert.strictEqual(report.attack.playableCombat, false);
  assert.strictEqual(report.attack.td.outcome, 'victory');
  assert.ok(report.attack.morale.tags.includes('morale.raid-scare'));

  assert.strictEqual(report.presentation.playable, false);
  assert.strictEqual(report.presentation.godot, false);
  assert.ok(report.presentation.hud);
  assert.ok(report.presentation.hud.snapshot);
  assert.strictEqual(report.presentation.hud.snapshot.resources.gold, report.sliceA.gold.remaining);
});

test('defeat outcome stays unplayable and does not claim a Godot session', () => {
  const report = runVerticalNarrative({
    seed: 2,
    outcome: 'defeat',
  });
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.intro.crew.templateId, 'crew.shape.mixed');
  assert.strictEqual(report.sliceA.crew.templateId, 'crew.shape.mixed');
  assert.strictEqual(report.attack.td.outcome, 'defeat');
  assert.strictEqual(report.attack.playableCombat, false);
  assert.strictEqual(report.presentation.playable, false);
});

test('vertical host STATUS stays honest about Godot', () => {
  const status = fs.readFileSync(path.join(HOST_DIR, 'STATUS.md'), 'utf8');
  assert.match(status, /Not Godot-playable/i);
  assert.doesNotMatch(status, /Godot-playable session/i);
  const source = fs.readFileSync(path.join(HOST_DIR, 'index.js'), 'utf8');
  assert.match(source, /runIntroFlow/);
  assert.match(source, /runSliceAScenario/);
  assert.match(source, /runAttackInterstitial/);
  assert.match(source, /projectHostReport/);
});
