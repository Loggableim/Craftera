'use strict';

/**
 * Intro host: cinematic paths, mixed/expert-heavy crew, crew snapshot.
 * Not playable. No kernel world step. Does not load video.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const {
  DEFAULT_TEMPLATE,
  CINEMATIC_INTRO_VIDEO,
  MOCKUP_CUTAWAY,
  MOCKUP_ROOM,
  MOCKUP_HUD,
  runIntroFlow,
} = require('../games/the-last-100/host/intro');

const ROOT = path.resolve(__dirname, '..');
const HOST_DIR = path.join(ROOT, 'games', 'the-last-100', 'host', 'intro');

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

test('intro flow accepts mixed crew, stays unplayable, and does not step a world', () => {
  const report = runIntroFlow({ seed: 3 });
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.godot, false);
  assert.strictEqual(report.kernelBound, false);
  assert.strictEqual(report.kernelStepsWorld, false);
  assert.strictEqual(report.seed, 3);
  assert.strictEqual(report.crew.templateId, DEFAULT_TEMPLATE);
  assert.strictEqual(report.crew.templateId, 'crew.shape.mixed');
  assert.strictEqual(report.crew.ok, true);
  assert.strictEqual(report.crew.size, 8);
  assert.strictEqual(report.crew.cost, 98);
  assert.ok(report.crew.cost <= report.crew.budget);
  assert.ok(report.crew.size <= report.crew.capacity);
  assert.strictEqual(report.crew.creationPointsAreNotGold, true);
  assert.strictEqual(report.crewSnapshot.crewSize, 8);
  assert.strictEqual(report.crewSnapshot.pointsRemaining, report.crew.remainingPoints);
  assert.ok(Array.isArray(report.crewSnapshot.members));
  assert.strictEqual(Object.hasOwn(report.crewSnapshot, 'residents'), false);

  assert.strictEqual(report.cinematic.introVideo, CINEMATIC_INTRO_VIDEO);
  assert.match(report.cinematic.introVideo, /design\/cinematics\/intro-bunker\.mp4$/);
  assert.match(report.cinematic.mockupCutaway, /design\/mockups\/concept-bunker-cutaway\.jpg$/);
  assert.strictEqual(report.cinematic.videoLoaded, false);
  assert.strictEqual(report.cinematic.stillLoaded, false);
  assert.ok(fs.existsSync(path.join(ROOT, CINEMATIC_INTRO_VIDEO)));
  assert.ok(fs.existsSync(path.join(ROOT, MOCKUP_CUTAWAY)));
  assert.ok(fs.existsSync(path.join(ROOT, MOCKUP_ROOM)));
  assert.ok(fs.existsSync(path.join(ROOT, MOCKUP_HUD)));
});

test('expert-heavy is accepted; other templates are not this intro path', () => {
  const report = runIntroFlow({ seed: 1, templateId: 'crew.shape.expert-heavy' });
  assert.strictEqual(report.playable, false);
  assert.strictEqual(report.crew.templateId, 'crew.shape.expert-heavy');
  assert.strictEqual(report.crew.ok, true);
  assert.strictEqual(report.crew.size, 4);
  assert.strictEqual(report.crew.cost, 100);
  assert.strictEqual(report.crewSnapshot.crewSize, 4);
  assert.ok(report.crew.members.some((line) => line.archetype === 'expert'));

  assert.throws(
    () => runIntroFlow({ templateId: 'crew.shape.generalist-heavy' }),
    (err) => err.code === 'unknown-template',
  );
});

test('intro host sources stay free of kernel and do not load cinematic bytes', () => {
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
  assert.match(status, /Not playable/i);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
