'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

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
  const liveAt = source.indexOf('res://data/live/slice_a_host_report.json');
  const stubAt = source.indexOf('res://data/slice_a_host_report.json');
  assert.ok(liveAt >= 0 && stubAt > liveAt);
  assert.match(source, /res:\/\/data\/live\/intro_flow\.json/);
  assert.match(source, /playable false/);
  assert.match(source, /Godot did not call Node/);
  assert.match(source, /JS bridge missing/);
  assert.doesNotMatch(source, /OS\.execute|simulation\/kernel|func tick\s*\(|gold_balance/);
});
