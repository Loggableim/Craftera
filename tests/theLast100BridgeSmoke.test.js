'use strict';

/**
 * SIM-10 Node bridge smoke: sidecar HTTP and/or file export.
 * Does not require the Godot editor. Optional Godot headless is non-fatal.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  REQUIRED_CHIPS,
  runBridgeSmoke,
  smokeFileExport,
  resolveGodotBinary,
} = require('../games/the-last-100/host/smoke');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'smoke-last100-bridge.js');
const STATUS = path.join(ROOT, 'games', 'the-last-100', 'host', 'smoke', 'STATUS.md');

test('bridge smoke module asserts positive chips and keeps survival gate closed', async () => {
  const report = await runBridgeSmoke({
    seed: 1,
    tryGodot: false,
  });
  assert.strictEqual(report.ok, true);
  assert.strictEqual(report.meets365DaySurvivalGate, false);
  assert.strictEqual(report.androidSidecar, false);
  assert.strictEqual(report.completeGame, false);
  assert.ok(report.steps.includes('sidecar'));
  assert.ok(report.steps.includes('file'));
  assert.ok(report.sidecar);
  assert.ok(report.file);
  assert.ok(report.sidecar.tickAfterAdvance > report.sidecar.tickBefore);
  assert.strictEqual(report.sidecar.acceptCrewSize, 8);
  for (let i = 0; i < REQUIRED_CHIPS.length; i += 1) {
    const key = REQUIRED_CHIPS[i];
    assert.ok(report.sidecar.chips[key] > 0, key);
    assert.ok(report.file.chips[key] > 0, key);
  }
  assert.ok(fs.existsSync(report.file.simAcceptPath));
  const onDisk = JSON.parse(fs.readFileSync(report.file.simAcceptPath, 'utf8'));
  assert.strictEqual(onDisk.meets365DaySurvivalGate, false);
  assert.ok(onDisk.hud.chips['hud.chip.food'] > 0);
});

test('file-only bridge smoke writes sim_accept_report without sidecar', () => {
  const file = smokeFileExport({ seed: 1 });
  assert.strictEqual(file.ok, true);
  assert.strictEqual(file.godotCallsNode, false);
  assert.ok(file.chips['hud.chip.power'] > 0);
  assert.ok(fs.existsSync(file.simAcceptPath));
});

test('CLI smoke-last100-bridge.js exits 0 and prints ok JSON', () => {
  const result = spawnSync(process.execPath, [SCRIPT, '--skip-godot', '--seed', '1'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.strictEqual(result.status, 0, result.stderr || result.stdout);
  const json = JSON.parse(result.stdout);
  assert.strictEqual(json.ok, true);
  assert.strictEqual(json.meets365DaySurvivalGate, false);
  assert.ok(json.sidecar.tickAfterAdvance > json.sidecar.tickBefore);
});

test('smoke status and package script document the bridge path', () => {
  const status = fs.readFileSync(STATUS, 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const sidecarDoc = fs.readFileSync(
    path.join(ROOT, 'games', 'the-last-100', 'godot', 'DESKTOP_SIDECAR.md'),
    'utf8',
  );
  assert.match(status, /smoke-last100-bridge/);
  assert.match(status, /meets365DaySurvivalGate/);
  assert.strictEqual(pkg.scripts['last100:smoke-bridge'], 'node scripts/smoke-last100-bridge.js');
  assert.match(sidecarDoc, /smoke-last100-bridge/);
  assert.ok(resolveGodotBinary() === null || typeof resolveGodotBinary().path === 'string');
});
