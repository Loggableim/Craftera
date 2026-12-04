'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createSidecarServer } = require('../host/sidecar');

function validateDefenseEvidence(marker, commands, screenshot) {
  assert.equal(marker?.confirmed, true, 'Defense was not confirmed.');
  assert.equal(marker.screenshot, 'visible-sim10-defense-confirmed.png');
  assert.match(marker.waveId || '', /^[A-Za-z0-9_-]+$/);
  assert.match(marker.stateHash || '', /^[0-9a-f]{64}$/);
  assert.ok(Number.isInteger(marker.tick) && marker.tick >= 0);
  assert.ok(Buffer.isBuffer(screenshot) && screenshot.length > 8 && screenshot.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')), 'Defense screenshot is missing or not PNG.');
  const matches = commands.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.body?.type === 'finish-defense');
  assert.equal(matches.length, 1, 'Expected exactly one successful defense finish in tape.');
  const { entry, index } = matches[0];
  assert.equal(entry.body.waveId, marker.waveId, 'Defense wave differs from tape.');
  assert.equal(entry.tick, marker.tick, 'Defense tick differs from tape.');
  assert.equal(entry.stateHash, marker.stateHash, 'Defense hash differs from tape.');
  return { screenshot: marker.screenshot, screenshotSha256: createHash('sha256').update(screenshot).digest('hex'), tapeIndex: index + 1, waveId: marker.waveId, tick: marker.tick, stateHash: marker.stateHash };
}

function discardDefenseEvidence(output) {
  for (const name of ['defense-pending.json', 'defense-confirmed.json', 'visible-sim10-defense-confirmed.png']) {
    try { fs.unlinkSync(path.join(output, name)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

async function snapshot(url) {
  const response = await fetch(new URL('/snapshot', url));
  if (!response.ok) throw new Error(`Snapshot request returned ${response.status}`);
  return response.json();
}

async function runGodot(executable, project, output, url, script = 'res://tools/test_visible_sim10.gd', packaged = false) {
  const projectArgs = packaged ? ['--audio-driver', 'Dummy', '--log-file', path.join(output, 'godot.log')]
    : ['--path', project, '--script', script];
  const child = spawn(executable, [
    '--rendering-method', 'gl_compatibility',
    '--rendering-driver', 'opengl3',
    '--resolution', '1280x720',
    ...projectArgs,
  ], {
    cwd: packaged ? path.dirname(executable) : undefined,
    env: { ...process.env, APPDATA: output, LAST100_SIDECAR_URL: url, LAST100_SIM10_CAPTURE: output },
    stdio: 'inherit',
    windowsHide: true,
  });
  const timeout = setTimeout(() => child.kill(), 300_000);
  try {
    const [code, signal] = await once(child, 'exit');
    if (code !== 0) throw new Error(`Godot stopped before completion (${signal ?? code})`);
  } finally {
    clearTimeout(timeout);
  }
}

async function replayCommands(options, initialCheckpoint, checkpointPath, commands) {
  fs.copyFileSync(initialCheckpoint, checkpointPath, fs.constants.COPYFILE_EXCL);
  const replay = createSidecarServer({ ...options, checkpointPath });
  try {
    const { url } = await replay.listen();
    let current = await snapshot(url);
    for (const [index, entry] of commands.entries()) {
      const body = { ...entry.body };
      if (Object.hasOwn(body, 'expectedSessionEpoch')) body.expectedSessionEpoch = current.sessionEpoch;
      const step = `Replay command ${index + 1} (${body.type})`;
      const response = await fetch(new URL('/command', url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${step} returned ${response.status}: ${await response.text()}`);
      current = await response.json();
      assert.equal(current.tick, entry.tick, `${step}: tick differs`);
      assert.equal(current.stateHash, entry.stateHash, `${step}: state hash differs`);
    }
    return await snapshot(url);
  } finally {
    await replay.close();
  }
}

async function replayRecordedRun(directory) {
  const initialCheckpoint = path.join(directory, 'initial.json');
  const tape = path.join(directory, 'commands.json');
  const hash = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const sourceHashes = { initial: hash(initialCheckpoint), commands: hash(tape) };
  const commands = JSON.parse(fs.readFileSync(tape, 'utf8'));
  assert.ok(Array.isArray(commands) && commands.length > 0, 'Expected a non-empty command tape.');
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-replay-only-'));
  const checkpointPath = path.join(output, 'run.json');
  const options = { seed: 4341, checkpointPath, port: 0, writeLiveEvent: false };
  const replayed = await replayCommands(options, initialCheckpoint, checkpointPath, commands);

  const reopened = createSidecarServer(options);
  try {
    const { url } = await reopened.listen();
    const restored = await snapshot(url);
    for (const key of ['bunkerId', 'tick', 'stateHash', 'commandCount']) {
      assert.equal(restored[key], replayed[key], `Reopened ${key} differs.`);
    }
    assert.notEqual(restored.sessionEpoch, replayed.sessionEpoch, 'Reopened sidecar reused its session epoch.');
  } finally {
    await reopened.close();
  }

  assert.equal(hash(initialCheckpoint), sourceHashes.initial, 'Initial checkpoint changed during replay.');
  assert.equal(hash(tape), sourceHashes.commands, 'Command tape changed during replay.');
  const evidence = {
    commands: commands.length,
    bunkerId: replayed.bunkerId,
    tick: replayed.tick,
    stateHash: replayed.stateHash,
    reopenedWithNewEpoch: true,
    sourceHashes,
    checkpointSha256: hash(checkpointPath),
    output,
  };
  const json = JSON.stringify(evidence, null, 2) + '\n';
  fs.writeFileSync(path.join(output, 'replay-evidence.json'), json, { flag: 'wx' });
  process.stdout.write(json);
}

async function runSuppliesBranch(executable, project, output, options, final) {
  const baseline = fs.readFileSync(options.checkpointPath);
  const branch = path.join(output, 'supplies');
  fs.mkdirSync(branch);
  const checkpointPath = path.join(branch, 'run.json');
  fs.writeFileSync(checkpointPath, baseline, { flag: 'wx' });
  const host = createSidecarServer({ ...options, checkpointPath });
  const records = [];
  let confirmed = false;
  const execute = host.session.command;
  host.session.command = (body) => {
    const before = host.session.snapshot();
    const result = execute(body);
    records.push({ body: structuredClone(body), before: structuredClone(before), after: structuredClone(result) });
    return result;
  };
  try {
    const { url } = await host.listen();
    const initial = await snapshot(url);
    assert.equal(initial.bunkerId, final.bunkerId);
    assert.equal(initial.stateHash, final.stateHash);
    assert.equal(initial.tick, 144);
    await runGodot(executable, project, branch, url, 'res://tools/test_visible_sim10_supplies.gd');
    const marker = JSON.parse(fs.readFileSync(path.join(branch, 'supplies-pending.json'), 'utf8'));
    const index = records.findIndex(({ after }) => after.tick === 168 && after.command?.type === 'advance' && after.command?.ok === true);
    assert.ok(index >= 0, 'Confirmed day advance missing from branch tape.');
    const record = records[index];
    assert.equal(record.before.tick, 167);
    assert.equal(marker.before.stateHash, record.before.stateHash);
    assert.equal(marker.after.stateHash, record.after.stateHash);
    assert.equal(marker.before.bunkerId, record.before.bunkerId);
    assert.equal(marker.after.sessionEpoch, record.after.sessionEpoch);
    assert.equal(record.after.command.detail.daysApplied, 1);
    assert.equal(record.after.command.detail.foodConsumed, 11);
    assert.equal(record.after.command.detail.waterConsumed, 11);
    for (const [resource, before, after] of [['food', 4, 5], ['water', 0, 1], ['power', 76, 72]]) {
      assert.equal(record.before.hud.resources[resource], before, `Before ${resource}`);
      assert.equal(record.after.hud.resources[resource], after, `After ${resource}`);
      assert.equal(record.after.command.detail.chipDeltas[resource], after - before, `${resource} delta`);
    }
    assert.ok(records.some(({ after }) => after.command?.type === 'configure-supply-shifts' && after.command?.ok === true && after.supplies?.enabled === true), 'Supply enable was not confirmed.');
    const shifts = record.after.command.detail.supplyShifts;
    assert.deepEqual(shifts.map(({ resource, produced, powerSpent }) => ({ resource, produced, powerSpent })), [
      { resource: 'water', produced: 12, powerSpent: 2 }, { resource: 'food', produced: 12, powerSpent: 2 },
    ]);
    assert.deepEqual(marker.before.hud, record.before.hud);
    assert.deepEqual(marker.after.hud, record.after.hud);
    assert.equal(marker.screenshot, 'supplies-day-pending.png');
    const screenshots = Object.fromEntries(['before', 'after', 'day'].map((phase) => {
      const file = fs.readFileSync(path.join(branch, `supplies-${phase}-pending.png`));
      assert.equal(file.subarray(0, 16).toString('hex'), '89504e470d0a1a0a0000000d49484452');
      assert.equal(file.readUInt32BE(16), 800);
      assert.equal(file.readUInt32BE(20), 450);
      return [phase, { file: `supplies-${phase}-confirmed.png`, sha256: createHash('sha256').update(file).digest('hex') }];
    }));
    assert.ok(fs.readFileSync(options.checkpointPath).equals(baseline), 'Baseline checkpoint changed during supplies branch.');
    const tape = records.map(({ body, after }) => ({ body, tick: after.tick, stateHash: after.stateHash }));
    fs.writeFileSync(path.join(branch, 'supplies-commands.json'), JSON.stringify(tape, null, 2) + '\n', { flag: 'wx' });
    for (const [phase, evidence] of Object.entries(screenshots)) {
      fs.renameSync(path.join(branch, `supplies-${phase}-pending.png`), path.join(branch, evidence.file));
    }
    fs.writeFileSync(path.join(branch, 'supplies-confirmed.json'), JSON.stringify({ tapeIndex: index + 1, bunkerId: record.after.bunkerId, before: record.before, after: record.after, screenshot: screenshots.day.file, screenshotSha256: screenshots.day.sha256, screenshots }, null, 2) + '\n', { flag: 'wx' });
    fs.unlinkSync(path.join(branch, 'supplies-pending.json'));
    confirmed = true;
    console.log(`PASS: separate supplies branch, tick 167 → 168, tape index ${index + 1}`);
  } finally {
    await host.close();
    if (!confirmed) {
      const captures = ['before', 'after', 'day'].flatMap((phase) => [`supplies-${phase}-pending.png`, `supplies-${phase}-confirmed.png`]);
      for (const name of ['supplies-pending.json', 'supplies-confirmed.json', 'supplies-commands.json', ...captures]) {
        try { fs.unlinkSync(path.join(branch, name)); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    }
  }
}

async function main() {
  if (process.argv[2] === '--replay-only') {
    assert.equal(process.argv.length, 4, 'Usage: replay-visible-sim10.js --replay-only <artifact-directory>');
    return replayRecordedRun(path.resolve(process.argv[3]));
  }
  const suppliesOnly = process.argv[2] === '--supplies-only';
  const packaged = process.argv[2] === '--packaged';
  if (packaged) {
    assert.equal(process.argv.length, 4, 'Usage: replay-visible-sim10.js --packaged <QA-release.exe>');
    assert.notEqual(process.env.LAST100_SIM10_SUPPLIES, '1', 'Use the source runner for the separate supplies continuation.');
  }
  if (suppliesOnly) {
    assert.ok(process.argv.length === 4 || process.argv.length === 5, 'Usage: replay-visible-sim10.js --supplies-only <completed-run-directory> [Godot console executable]');
  }
  const executable = (packaged ? process.argv[3] : process.argv[suppliesOnly ? 4 : 2]) || process.env.GODOT_BIN;
  if (!executable) throw new Error('Provide the Godot console executable as the first argument or GODOT_BIN.');
  if (process.platform !== 'win32') throw new Error('This probe uses Windows OpenGL and an isolated APPDATA profile.');
  const project = path.resolve(__dirname, '../godot');
  if (suppliesOnly) {
    const source = path.resolve(process.argv[3]);
    const baseline = fs.readFileSync(path.join(source, 'run.json'));
    assert.ok(baseline.equals(fs.readFileSync(path.join(source, 'replay', 'run.json'))), 'The completed run and replay checkpoints differ.');
    const commands = JSON.parse(fs.readFileSync(path.join(source, 'commands.json'), 'utf8'));
    const output = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-render-supplies-'));
    const checkpointPath = path.join(output, 'run.json');
    fs.writeFileSync(checkpointPath, baseline, { flag: 'wx' });
    const options = { seed: 4341, checkpointPath, port: 0, writeLiveEvent: false };
    const host = createSidecarServer(options);
    let final;
    try {
      const { url } = await host.listen();
      final = await snapshot(url);
      assert.equal(final.tick, 144);
      assert.equal(final.tick, commands.at(-1)?.tick);
      assert.equal(final.stateHash, commands.at(-1)?.stateHash);
    } finally {
      await host.close();
    }
    console.log(`QA artifacts: ${output}`);
    return runSuppliesBranch(executable, project, output, options, final);
  }
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-visible-sim10-'));
  const game = packaged ? path.resolve(executable) : executable;
  const artifactHashes = () => Object.fromEntries([game, game.replace(/\.exe$/i, '.pck')]
    .map((file) => [file, createHash('sha256').update(fs.readFileSync(file)).digest('hex')]));
  if (packaged) assert.match(game, /\.exe$/i);
  const packageInputs = packaged ? artifactHashes() : null;
  const options = { seed: 4341, checkpointPath: path.join(output, 'run.json'), port: 0, writeLiveEvent: false };
  let published = false;
  try {
  console.log(`QA artifacts: ${output}`);

  const host = createSidecarServer(options);
  const initialCheckpoint = path.join(output, 'initial.json');
  fs.copyFileSync(options.checkpointPath, initialCheckpoint, fs.constants.COPYFILE_EXCL);
  const commands = [];
  const execute = host.session.command;
  host.session.command = (body) => {
    const request = structuredClone(body);
    const result = execute(body);
    commands.push({ body: request, tick: result.tick, stateHash: result.stateHash });
    return result;
  };
  let final;
  try {
    const { url } = await host.listen();
    await runGodot(game, project, output, url, undefined, packaged);
    final = await snapshot(url);
    if (final.stateHash == null || final.trade?.gold !== 30 || final.materials?.['spare-parts'] !== 8) {
      throw new Error('The final host snapshot is missing the confirmed trade balance.');
    }
  } finally {
    await host.close();
  }
  assert.ok(commands.length > 0, 'No successful host commands were recorded.');
  fs.writeFileSync(path.join(output, 'commands.json'), JSON.stringify(commands, null, 2));

  const replayDirectory = path.join(output, 'replay');
  fs.mkdirSync(replayDirectory);
  const replayCheckpoint = path.join(replayDirectory, 'run.json');
  const replayed = await replayCommands(options, initialCheckpoint, replayCheckpoint, commands);
  assert.equal(replayed.bunkerId, final.bunkerId, 'Replay bunker identity differs.');
  assert.equal(replayed.tick, final.tick, 'Replay final tick differs.');
  assert.equal(replayed.stateHash, final.stateHash, 'Replay final state hash differs.');
  assert.equal(replayed.trade?.gold, final.trade.gold, 'Replay final gold differs.');
  assert.equal(replayed.materials?.['spare-parts'], final.materials['spare-parts'], 'Replay final parts differ.');
  assert.ok(fs.readFileSync(replayCheckpoint).equals(fs.readFileSync(options.checkpointPath)), 'Replay checkpoint differs byte for byte.');

  const reopened = createSidecarServer(options);
  try {
    const { url } = await reopened.listen();
    const restored = await snapshot(url);
    if (restored.stateHash !== final.stateHash || restored.tick !== final.tick) {
      throw new Error('The final state changed after reopening the checkpoint.');
    }
    assert.equal(restored.bunkerId, final.bunkerId, 'Reopened bunker identity differs.');
    assert.notEqual(restored.sessionEpoch, final.sessionEpoch, 'Reopened sidecar reused its session epoch.');
  } finally {
    await reopened.close();
  }
  const marker = JSON.parse(fs.readFileSync(path.join(output, 'defense-pending.json'), 'utf8'));
  const screenshot = fs.readFileSync(path.join(output, 'visible-sim10-defense-confirmed.png'));
  const defenseEvidence = validateDefenseEvidence(marker, commands, screenshot);
  if (packaged) {
    assert.deepEqual(artifactHashes(), packageInputs, 'The release EXE or QA PCK changed during the run.');
    fs.writeFileSync(path.join(output, 'packaged-sim10.json'), JSON.stringify({
      artifacts: packageInputs, commandCount: commands.length, tick: final.tick, stateHash: final.stateHash,
    }, null, 2) + '\n', { flag: 'wx' });
  }
  fs.writeFileSync(path.join(output, 'defense-confirmed.json'), JSON.stringify(defenseEvidence, null, 2) + '\n', { flag: 'wx' });
  fs.unlinkSync(path.join(output, 'defense-pending.json'));
  published = true;
  if (process.env.LAST100_SIM10_SUPPLIES === '1') await runSuppliesBranch(executable, project, output, options, final);
  console.log(`PASS: visible SIM-10, ${commands.length} replayed commands and persisted checkpoint, tick ${final.tick}, hash ${final.stateHash}`);
  } finally {
    if (!published) {
      discardDefenseEvidence(output);
    }
  }
}

module.exports = { validateDefenseEvidence, discardDefenseEvidence };
if (require.main === module) main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
