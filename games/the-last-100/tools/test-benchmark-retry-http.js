// Synthetic MAX_SAFE_INTEGER tick forces the real benchmark worker to fail.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');
const { createSidecarServer } = require('../host/sidecar');
const { loadKernel, sha256Hex } = require('../../../simulation/kernel');
const { livingIds } = require('../host/dayCycle');
const { catalogLife, readCalendarId } = require('../host/calendar');
const exec = promisify(execFile);

async function main() {
  const godot = process.argv[2] || process.env.GODOT_BIN;
  if (!godot) throw new Error('Provide Godot console executable or GODOT_BIN.');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-benchmark-failed-'));
  const checkpointPath = path.join(directory, 'run.json');
  const server = createSidecarServer({ checkpointPath, port: 0, writeLiveEvent: false });
  try {
    const saved = JSON.parse(server.session.saveCheckpoint());
    const kernel = loadKernel(saved.state.kernel);
    const life = catalogLife(30, 90, readCalendarId(kernel.exportState(), saved.state.scenario.stockId));
    while (livingIds(kernel.exportState()).length < 100) {
      const [{ entityId: id }] = kernel.apply([{ type: 'create-entity', payload: {} }]);
      kernel.apply([{ type: 'begin-life', payload: { id, ...life } }]);
    }
    kernel.apply([{ type: 'advance', payload: { ticks: Number.MAX_SAFE_INTEGER - kernel.tick } }]);
    saved.state.kernel = kernel.save();
    saved.digest = sha256Hex(JSON.stringify(saved.state));
    server.session.loadCheckpoint(JSON.stringify(saved));
    const { url } = await server.listen();
    const snapshot = async () => { const r = await fetch(url + '/snapshot'); assert.equal(r.status, 200); return r.json(); };
    const before = await snapshot();
    assert.equal(before.benchmark.population, 100);
    const request = async (type, options = {}) => { const r = await fetch(url + '/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, ...options }) }); assert.equal(r.status, 200); return r.json(); };
    const submitted = await request('submit-benchmark', { expectedBunkerId: before.bunkerId });
    assert.equal(submitted.benchmark.status, 'pending');
    let failed;
    for (let i = 0; i < 400; i++) { failed = await snapshot(); if (failed.benchmark.status !== 'pending') break; await delay(25); }
    assert.equal(failed.benchmark.status, 'failed');
    assert.equal(failed.benchmark.retryable, true);
    assert.equal(failed.benchmark.checkpointHash, before.stateHash);
    const jobPath = path.join(checkpointPath + '.benchmark', 'jobs', createHash('sha256').update(before.bunkerId).digest('hex') + '.json');
    const job = fs.readFileSync(jobPath);
    const checkpoint = fs.readFileSync(checkpointPath);
    const bodies = [];
    const execute = server.session.command;
    server.session.command = (body) => { bodies.push(structuredClone(body)); return execute(body); };
    console.log('REAL FAILURE', JSON.stringify({ bunkerId: before.bunkerId, stateHash: before.stateHash, error: failed.benchmark.error, jobSha256: createHash('sha256').update(job).digest('hex') }));
    const { stdout, stderr } = await exec(godot, ['--headless', '--path', path.resolve(__dirname, '../godot'), '--script', 'res://tools/test_desktop_benchmark_retry_http.gd'], { env: { ...process.env, APPDATA: directory, LAST100_SIDECAR_URL: url }, timeout: 30000 });
    assert.match(stdout, /PASS real failed worker/);
    const retries = bodies.filter((body) => body.type === 'submit-benchmark');
    assert.deepEqual(retries, [{
      type: 'submit-benchmark',
      expectedBunkerId: before.bunkerId,
      expectedSessionEpoch: failed.sessionEpoch,
      expectedCheckpointHash: failed.benchmark.checkpointHash,
    }]);
    assert.ok(fs.readFileSync(jobPath).equals(job));
    assert.ok(fs.readFileSync(checkpointPath).equals(checkpoint));
    const after = await snapshot();
    assert.equal(after.stateHash, before.stateHash);
    assert.equal(after.commandCount, before.commandCount);
    console.log(stdout.trim());
    if (stderr.trim()) console.log(stderr.trim());
    console.log('PASS same immutable frozen job and live state; isolated artifacts:', directory);
  } finally { await server.close(); }
}
main().catch((error) => { console.error(error.stdout || '', error.stderr || '', error.stack); process.exitCode = 1; });
