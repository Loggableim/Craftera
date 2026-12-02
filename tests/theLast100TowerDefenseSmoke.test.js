'use strict';

/**
 * TD smoke host: Dust Gate start/resolve, no combat sim, no kernel.
 * Cinematic still is a path string only.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  DUST_GATE,
  ATTACK_APPROACH_STILL,
  runTdSmoke,
} = require('../games/the-last-100/host/tower-defense');

const ROOT = path.resolve(__dirname, '..');
const HOST_DIR = path.join(ROOT, 'games', 'the-last-100', 'host', 'tower-defense');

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

test('Dust Gate victory smoke stays a descriptor, not playable combat', () => {
  const report = runTdSmoke();
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.kernelBound, false);
  assert.strictEqual(report.playableCombat, false);
  assert.strictEqual(report.combatSimulated, false);
  assert.strictEqual(report.notInSliceA, true);
  assert.strictEqual(report.includedInSliceA, false);
  assert.strictEqual(report.separateLevels, true);
  assert.strictEqual(report.inBunkerTickOnly, false);
  assert.strictEqual(report.levelId, DUST_GATE);
  assert.strictEqual(report.levelId, 'td.level.dust-gate');
  assert.strictEqual(report.outcome, 'victory');
  assert.strictEqual(report.combatSimulatedOnResult, false);
  assert.strictEqual(report.started.status, 'in-progress');
  assert.strictEqual(report.started.combatSimulated, false);
  assert.ok(report.waves.length >= 1);
  assert.ok(report.waves.every((wave) => wave.stub === true));
  assert.strictEqual(Object.prototype.hasOwnProperty.call(report, 'kills'), false);
});

test('defeat is an explicit host record and the still is a path, not a load', () => {
  const report = runTdSmoke({ outcome: 'defeat' });
  assert.strictEqual(report.outcome, 'defeat');
  assert.strictEqual(report.playableCombat, false);
  assert.strictEqual(report.notInSliceA, true);
  assert.strictEqual(report.cinematic.attackApproachStill, ATTACK_APPROACH_STILL);
  assert.match(report.cinematic.attackApproachStill, /attack-approach\.jpg$/);
  assert.strictEqual(report.cinematic.videoLoaded, false);
  assert.strictEqual(report.cinematic.stillLoaded, false);
  assert.doesNotMatch(report.cinematic.attackApproachStill, /\.mp4$/);

  assert.throws(
    () => runTdSmoke({ outcome: 'draw' }),
    (err) => err.code === 'unknown-outcome',
  );
});

test('TD smoke sources stay free of kernel and do not load cinematic bytes', () => {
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
    assert.strictEqual(source.includes('intro-bunker.mp4'), false, label);
    assert.strictEqual(source.includes('VideoStream'), false, label);
  }
  const status = fs.readFileSync(path.join(HOST_DIR, 'STATUS.md'), 'utf8');
  assert.match(status, /Not playable combat/i);
  assert.match(status, /does not load/i);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
