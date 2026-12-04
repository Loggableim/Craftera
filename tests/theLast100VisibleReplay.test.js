'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createSidecarServer } = require('../games/the-last-100/host/sidecar');
const { validateDefenseEvidence } = require('../games/the-last-100/tools/replay-visible-sim10');

test('an existing tape replays through localhost and reopens without launching Godot', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-replay-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const checkpointPath = path.join(root, 'run.json');
  const initial = path.join(root, 'initial.json');
  const host = createSidecarServer({ seed: 4341, checkpointPath, port: 0, writeLiveEvent: false });
  fs.copyFileSync(checkpointPath, initial);
  const commands = [];
  let snapshot;
  try {
    const { url } = await host.listen();
    snapshot = await (await fetch(new URL('/snapshot', url))).json();
    for (const body of [
      { type: 'save-checkpoint', name: 'replay-test' },
      { type: 'resume' },
      { type: 'advance', ticks: 1, expectedSessionEpoch: snapshot.sessionEpoch },
      { type: 'restore-checkpoint', name: 'replay-test' },
    ]) {
      const response = await fetch(new URL('/command', url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 200);
      snapshot = await response.json();
      commands.push({ body, tick: snapshot.tick, stateHash: snapshot.stateHash });
    }
  } finally {
    await host.close();
  }
  const tape = path.join(root, 'commands.json');
  fs.writeFileSync(tape, JSON.stringify(commands));
  const sourceBytes = [initial, tape, checkpointPath].map((file) => fs.readFileSync(file));
  const tool = require.resolve('../games/the-last-100/tools/replay-visible-sim10');
  const evidence = JSON.parse(execFileSync(process.execPath, [tool, '--replay-only', root], {
    encoding: 'utf8',
    env: { ...process.env, TEMP: root, TMP: root, TMPDIR: root, GODOT_BIN: 'nonexistent-godot-for-replay-only' },
    timeout: 20_000,
  }));
  assert.equal(evidence.commands, 4);
  assert.equal(evidence.bunkerId, snapshot.bunkerId);
  assert.equal(evidence.stateHash, snapshot.stateHash);
  assert.equal(evidence.tick, snapshot.tick);
  assert.equal(evidence.reopenedWithNewEpoch, true);
  assert.deepEqual([initial, tape, checkpointPath].map((file) => fs.readFileSync(file)), sourceBytes);
});

test('defense proof names its own screenshot', () => {
  const sha = 'a'.repeat(64);
  const marker = {
    screenshot: 'visible-sim10-defense-confirmed.png', confirmed: true, waveId: 'w1', tick: 24, stateHash: sha,
  };
  const commands = [{ body: { type: 'finish-defense', waveId: 'w1' }, tick: 24, stateHash: sha }];
  const png = Buffer.from('89504e470d0a1a0a00', 'hex');
  assert.equal(validateDefenseEvidence(marker, commands, png).screenshot, marker.screenshot);
});
