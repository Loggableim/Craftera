'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { exportHostSnapshots, HOST_FILE, CREW_FILE } = require('../games/the-last-100/host/exportSnapshot');

const ROOT = path.resolve(__dirname, '..');
const BRIDGE = path.join(ROOT, 'games', 'the-last-100', 'godot', 'scripts', 'host_file_bridge.gd');

test('the node helper writes a live host report and crew file', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-host-'));
  try {
    const written = exportHostSnapshots({ seed: 1, outDir });
    assert.strictEqual(written.playable, false);
    assert.strictEqual(written.godotCallsNode, false);
    assert.strictEqual(written.hostDoc.playable, false);
    assert.strictEqual(written.hostDoc.live, true);
    assert.strictEqual(written.hostDoc.godotCallsNode, false);
    assert.strictEqual(written.crewDoc.playable, false);
    assert.strictEqual(written.crewDoc.crewSize, 8);
    assert.strictEqual(written.crewDoc.pointsRemaining, 2);
    assert.strictEqual(written.crewDoc.templateId, 'crew.shape.mixed');
    assert.ok(written.hostDoc.hud.chips['hud.chip.food'] >= 0);
    assert.strictEqual(written.hostDoc.hud.chips['hud.chip.gold'], written.hostDoc.hud.resources.gold);
    assert.strictEqual(written.hostDoc.overlay.edges[0].broken, true);
    const hostOnDisk = JSON.parse(fs.readFileSync(path.join(outDir, HOST_FILE), 'utf8'));
    const crewOnDisk = JSON.parse(fs.readFileSync(path.join(outDir, CREW_FILE), 'utf8'));
    assert.strictEqual(hostOnDisk.stateHash, written.hostDoc.stateHash);
    assert.strictEqual(crewOnDisk.members.length, 2);
    const again = exportHostSnapshots({ seed: 1, outDir });
    assert.strictEqual(again.hostDoc.stateHash, written.hostDoc.stateHash);
    const other = exportHostSnapshots({ seed: 2, outDir: path.join(outDir, 'other') });
    assert.notStrictEqual(other.hostDoc.stateHash, written.hostDoc.stateHash);
    assert.strictEqual(other.crewDoc.crewSize, written.crewDoc.crewSize);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('the godot file bridge prefers the live path and does not spawn node', () => {
  const source = fs.readFileSync(BRIDGE, 'utf8');
  const simAt = source.indexOf('res://data/live/sim_accept_report.json');
  const liveAt = source.indexOf('res://data/live/slice_a_host_report.json');
  const stubAt = source.indexOf('res://data/slice_a_host_report.json');
  const loadAt = source.indexOf('func load_host_report');
  const simRead = source.indexOf('sim_accept_report.json', loadAt);
  const sliceLoad = source.indexOf('_load(LIVE_HOST', loadAt);
  assert.ok(simAt >= 0 && simAt < liveAt && stubAt > liveAt);
  assert.ok(loadAt >= 0 && simRead > loadAt && sliceLoad > simRead);
  assert.match(source, /res:\/\/data\/live\/intro_flow\.json/);
  assert.match(source, /playable false/);
  assert.match(source, /Godot did not call Node/);
  assert.match(source, /JS bridge missing/);
  assert.match(source, /hud\.chip\.food/);
  assert.doesNotMatch(source, /OS\.execute|simulation\/kernel|func tick\s*\(|gold_balance/);
  assert.match(source, /Not a 365-day survival run/);
});

test('the export helper also writes the sim-accept report', () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-sim-'));
  try {
    const result = spawnSync(process.execPath, [
      path.join(ROOT, 'scripts', 'export-last100-host.js'),
      '--seed',
      '1',
      '--out',
      outDir,
    ], { encoding: 'utf8' });
    assert.strictEqual(result.status, 0, result.stderr);
    const summary = JSON.parse(result.stdout);
    assert.strictEqual(summary.ok, true);
    assert.strictEqual(summary.playable, false);
    assert.strictEqual(summary.godotCallsNode, false);
    assert.strictEqual(summary.meets365DaySurvivalGate, false);
    const sim = JSON.parse(fs.readFileSync(path.join(outDir, 'sim_accept_report.json'), 'utf8'));
    assert.strictEqual(sim.meets365DaySurvivalGate, false);
    assert.strictEqual(sim.playable, false);
    assert.strictEqual(sim.hud.chips['hud.chip.food'], 16);
    assert.strictEqual(sim.overlay.edges[0].broken, true);
    assert.strictEqual(sim.stateHash, summary.simStateHash);
    const host = JSON.parse(fs.readFileSync(path.join(outDir, 'slice_a_host_report.json'), 'utf8'));
    assert.strictEqual(host.playable, false);
    assert.notStrictEqual(host.stateHash, sim.stateHash);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
