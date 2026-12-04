'use strict';

// QA-only runner. --godot tests source; --exe requires a separately built QA PCK.
// This never exports, changes a project main scene or uses a live checkpoint.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createSidecarServer } = require('../host/sidecar/server');

async function fileSha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const [mode, executable, extra] = process.argv.slice(2);
  if (!['--godot', '--exe'].includes(mode) || !executable || extra) {
    throw new Error('Usage: node games/the-last-100/tools/run-windows-package-qa.js (--godot|--exe) <absolute executable>');
  }
  if (!path.isAbsolute(executable) || !fs.existsSync(executable)) throw new Error('Supply an existing absolute executable path.');
  const pck = mode === '--exe' ? path.join(path.dirname(executable), path.parse(executable).name + '.pck') : null;
  if (pck && !fs.existsSync(pck)) {
    throw new Error('The QA executable needs its matching PCK beside it.');
  }
  const artifact = pck ? { executable, executableSha256: await fileSha256(executable), pck, pckSha256: await fileSha256(pck) } : null;
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-win-package-qa-'));
  const host = createSidecarServer({ seed: 11, checkpointPath: path.join(output, 'run.json'), port: 0, writeLiveEvent: false });
  const commands = [];
  const execute = host.session.command;
  host.session.command = body => { commands.push(structuredClone(body)); return execute(body); };
  try {
    const before = host.session.snapshot();
    const { url } = await host.listen();
    const project = path.resolve(__dirname, '../godot');
    const args = mode === '--godot'
      ? ['--headless', '--path', project, 'res://tools/windows_package_qa/qa_entry.tscn']
      : ['--headless'];
    const child = spawn(executable, args, { cwd: mode === '--exe' ? path.dirname(executable) : project,
      env: { ...process.env, APPDATA: output, LAST100_SIDECAR_URL: url }, windowsHide: true });
    let log = '';
    child.stdout.on('data', data => { log += data; });
    child.stderr.on('data', data => { log += data; });
    const timer = setTimeout(() => child.kill(), 30000);
    let code, signal;
    try { [code, signal] = await new Promise((resolve, reject) => {
      child.once('error', reject); child.once('exit', (value, sig) => resolve([value, sig]));
    }); } finally { clearTimeout(timer); }
    const lines = log.split(/\r?\n/).filter(line => line.startsWith('WINDOWS_QA_CONFIRMED '));
    assert.equal(code, 0, `QA process failed (${signal || code}): ${log.slice(-6000)}`);
    assert.equal(lines.length, 1, 'Expected one QA confirmation marker.');
    const proof = JSON.parse(lines[0].slice('WINDOWS_QA_CONFIRMED '.length));
    const after = host.session.snapshot();
    assert.equal(commands.length, 1);
    assert.equal(commands[0].type, 'assign-job');
    assert.equal(before.commandCount, 0);
    assert.equal(after.commandCount, 1);
    assert.equal(proof.bunkerId, before.bunkerId);
    assert.equal(proof.sessionEpoch, before.sessionEpoch);
    assert.equal(proof.beforeHash, before.stateHash);
    assert.equal(proof.afterHash, after.stateHash);
    assert.notEqual(after.stateHash, before.stateHash);
    assert.equal(after.work.residents.find(row => row.id === proof.residentId)?.jobId, proof.jobId);
    assert.equal(commands[0].residentId, proof.residentId);
    assert.equal(commands[0].jobId, proof.jobId);
    if (artifact) {
      assert.equal(await fileSha256(executable), artifact.executableSha256, 'QA executable changed during the run.');
      assert.equal(await fileSha256(pck), artifact.pckSha256, 'QA pack changed during the run.');
    }
    console.log(JSON.stringify({ result: 'PASS', mode, output, ...(artifact ? { artifact } : {}), proof }));
  } finally { await host.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
