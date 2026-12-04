'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const build = path.join(__dirname, 'build.js');

function runNode(args, cwd) {
  const result = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout || String(result.error));
  return result.stdout.trim();
}

function hash(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

test('installable package reproduces the same tarball and supports the game imports', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-package-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const first = path.join(root, 'first');
  const second = path.join(root, 'second');
  fs.mkdirSync(first);
  fs.mkdirSync(second);
  const artifact = JSON.parse(runNode([build, '--out', first], root));
  const repeated = JSON.parse(runNode([build, '--out', second], root));
  assert.equal(artifact.sha256, hash(artifact.file));
  assert.equal(artifact.sha256, repeated.sha256);
  const retry = spawnSync(process.execPath, [build, '--out', first], { encoding: 'utf8' });
  assert.equal(retry.status, 1);
  assert.match(retry.stderr, /EEXIST/);
  assert.equal(hash(artifact.file), artifact.sha256);
  const internal = spawnSync(process.execPath, [build, '--out', __dirname], { encoding: 'utf8' });
  assert.equal(internal.status, 1);
  assert.match(internal.stderr, /outside the repository/);
  const local = path.join(root, 'consumer');
  fs.mkdirSync(local);
  fs.writeFileSync(path.join(local, 'package.json'), '{}');
  const npm = require('./runNpm');
  npm(['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    '--cache', path.join(root, 'npm-cache'), artifact.file], local);
  const observed = runNode(['-e', `
    const assert = require('node:assert/strict');
    const {canonicalJson, createKernel, loadKernel, loadSnapshot, replayLog, createReplayLog, sha256Hex} = require('@craftera/simulation/kernel');
    const {createCommandEnvelope, createSnapshotEnvelope} = require('@craftera/simulation/contract');
    const {formatEntityId} = require('@craftera/simulation/kernel/ids');
    const {createSaveDocument} = require('@craftera/simulation/kernel/persistence');
    const {writeSeededHostReport} = require('@craftera/simulation/harness/liveReport');
    assert.equal(require('@craftera/simulation').createKernel, createKernel);
    assert.equal(require('@craftera/simulation').loadSnapshot, loadSnapshot);
    assert.deepEqual(Object.keys(require('@craftera/simulation/kernel/ids')), ['formatEntityId']);
    assert.deepEqual(Object.keys(require('@craftera/simulation/kernel/persistence')), ['createSaveDocument']);
    assert.equal(formatEntityId(42), 'e42');
    const commands = [{type:'advance',payload:{ticks:3}}];
    const kernel = createKernel({seed:11});
    const before = kernel.saveJson();
    assert.throws(() => createCommandEnvelope(Number.MAX_SAFE_INTEGER + 1, []), TypeError);
    assert.throws(() => createCommandEnvelope(0, Array(1)), TypeError);
    assert.deepEqual(kernel.applyEnvelope(createCommandEnvelope(0, [])), []);
    assert.throws(() => kernel.applyEnvelope(createCommandEnvelope(0, [
      ...commands, { type: 'unknown-command' },
    ])), { code: 'unknown-command' });
    assert.equal(kernel.saveJson(), before);
    kernel.applyEnvelope(createCommandEnvelope(0, commands));
    const hash = kernel.stateHash();
    const snapshot = createSnapshotEnvelope(kernel.snapshot());
    const altered = structuredClone(snapshot);
    altered.state.tick += 1;
    assert.throws(() => loadSnapshot(altered), {code:'hash-mismatch'});
    assert.equal(loadSnapshot(JSON.stringify(snapshot)).saveJson(), kernel.saveJson());
    const blockedRng = kernel.save();
    blockedRng.state.rng.s.fill(0);
    blockedRng.stateHash = sha256Hex(canonicalJson(blockedRng.state));
    assert.throws(() => loadKernel(blockedRng), {code:'invalid-save'});
    assert.throws(() => loadSnapshot({
      ...snapshot, state: blockedRng.state, stateHash: blockedRng.stateHash,
    }), {code:'invalid-save'});
    assert.throws(() => createSaveDocument(blockedRng.state), {code:'invalid-save'});
    assert.equal(loadKernel(createSaveDocument(kernel.exportState())).stateHash(), hash);
    assert.equal(replayLog(createReplayLog(11, [commands])).stateHash(), hash);
    const defaultKernel = createKernel();
    defaultKernel.apply(commands);
    assert.equal(replayLog(createReplayLog(undefined, [commands])).stateHash(), defaultKernel.stateHash());
    assert.throws(() => createReplayLog(true, []), { code: 'invalid-seed' });
    assert.throws(() => require('@craftera/simulation/simulation/kernel/state'), {code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
    assert.throws(() => writeSeededHostReport({seed:11}), /outDir/);
    const output = writeSeededHostReport({seed:11, outDir: './reports'});
    assert.equal(output.playable, false);
    assert.equal(output.report.godotCallsNode, false);
    console.log(hash);
  `], local);
  assert.match(observed, /^[a-f0-9]{64}$/);

  const readme = fs.readFileSync(path.join(local, 'node_modules', '@craftera', 'simulation', 'README.md'), 'utf8');
  const example = /<!-- independent-content-example -->\r?\n```js\r?\n([\s\S]*?)\r?\n```/.exec(readme);
  assert.ok(example, 'installed README contains the independent content example');
  const exampleHash = runNode(['-e', example[1]], local);
  assert.equal(exampleHash, 'f2071ed9ec8a765bcdbc85cecc5db7382832d3611dc5449ee07dc87bab19e3d6');
});
