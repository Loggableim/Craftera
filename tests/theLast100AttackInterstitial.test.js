'use strict';

/**
 * Attack interstitial: cinematic path strings, TD smoke, raid-scare morale.
 * Not playable combat. No kernel. Does not load video.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  RAID_SCARE,
  CINEMATIC_STILL,
  CINEMATIC_VIDEO,
  CINEMATIC_INTRO_STILL,
  CINEMATIC_INTRO_VIDEO,
  runAttackInterstitial,
} = require('../games/the-last-100/host/attack');

const ROOT = path.resolve(__dirname, '..');
const HOST_DIR = path.join(ROOT, 'games', 'the-last-100', 'host', 'attack');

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

test('attack interstitial composes TD victory, raid-scare, and cinematic paths', () => {
  const report = runAttackInterstitial({ seed: 4, outcome: 'victory' });
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.kernelBound, false);
  assert.strictEqual(report.playableCombat, false);
  assert.strictEqual(report.seed, 4);
  assert.strictEqual(report.td.outcome, 'victory');
  assert.strictEqual(report.td.playableCombat, false);
  assert.strictEqual(report.td.notInSliceA, true);
  assert.strictEqual(report.td.levelId, 'td.level.dust-gate');

  assert.strictEqual(report.morale.eventId, RAID_SCARE);
  assert.strictEqual(report.morale.eventId, 'raid-scare');
  assert.strictEqual(report.morale.notInSliceA, true);
  assert.strictEqual(report.morale.appliedToKernel, false);
  assert.strictEqual(report.morale.moodBefore, 50);
  assert.strictEqual(report.morale.mood, 25);
  assert.strictEqual(report.morale.bandId, 'strained');
  assert.ok(report.morale.tags.includes('morale.raid-scare'));

  assert.strictEqual(report.cinematic.still, CINEMATIC_STILL);
  assert.match(report.cinematic.still, /design\/cinematics\/attack-approach\.jpg$/);
  assert.match(report.cinematic.video, /design\/cinematics\/ASSET_CINEMATIC_ATTACK\.mp4$/);
  assert.match(report.cinematic.introVideo, /design\/cinematics\/intro-bunker\.mp4$/);
  assert.match(report.cinematic.introStill, /design\/cinematics\/ASSET_CINEMATIC_ATTACK_STILL\.jpg$/);
  assert.strictEqual(report.cinematic.videoLoaded, false);
  assert.strictEqual(report.cinematic.stillLoaded, false);
  assert.ok(fs.existsSync(path.join(ROOT, CINEMATIC_STILL)));
  assert.ok(fs.existsSync(path.join(ROOT, CINEMATIC_VIDEO)));
  assert.ok(fs.existsSync(path.join(ROOT, CINEMATIC_INTRO_VIDEO)));
  assert.ok(fs.existsSync(path.join(ROOT, CINEMATIC_INTRO_STILL)));
});

test('defeat outcome and optional cinematicAsset override stay unloaded', () => {
  const custom = 'games/the-last-100/design/cinematics/ASSET_CINEMATIC_ATTACK_STILL.jpg';
  const report = runAttackInterstitial({
    seed: 2,
    outcome: 'defeat',
    cinematicAsset: custom,
  });
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.td.outcome, 'defeat');
  assert.strictEqual(report.morale.tags[0], 'morale.raid-scare');
  assert.strictEqual(report.cinematic.still, custom);
  assert.strictEqual(report.cinematic.videoLoaded, false);
  assert.strictEqual(report.cinematic.stillLoaded, false);
});

test('attack interstitial sources stay free of kernel and do not load cinematic bytes', () => {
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
    assert.strictEqual(source.includes("require('node:fs')"), false, label);
    assert.strictEqual(source.includes('readFile'), false, label);
    assert.strictEqual(source.includes('VideoStream'), false, label);
  }
  const status = fs.readFileSync(path.join(HOST_DIR, 'STATUS.md'), 'utf8');
  assert.match(status, /Not playable combat/i);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
